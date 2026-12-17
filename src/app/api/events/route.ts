import { getDeskRuntime } from "@/lib/server/runtime";
import { diffActivity, getActivityData } from "@/lib/server/activity";
import { subscribeDeskStatus } from "@/lib/server/desk-events";
import type { DeskStatus } from "@/lib/desk";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ACTIVITY_DELTA_MS = 2_500;
const KEEPALIVE_MS = 15_000;
const encoder = new TextEncoder();

export async function GET(request: Request) {
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let ready = false;
      let pendingStatuses: DeskStatus[] = [];
      let unsubscribe = () => {};
      let deltaTimer: ReturnType<typeof setInterval> | null = null;
      let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
      let deltaBusy = false;

      const close = () => {
        if (closed) return;
        closed = true;
        if (deltaTimer) clearInterval(deltaTimer);
        if (keepaliveTimer) clearInterval(keepaliveTimer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      cleanup = close;

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch (error) {
          console.error("SSE send failed:", error);
          close();
        }
      };

      unsubscribe = subscribeDeskStatus((status) => {
        if (closed) return;
        if (!ready) pendingStatuses.push(status);
        else send("status", status);
      });

      try {
        const initialStatus = getDeskRuntime().statusPayload();
        let baseline = await getActivityData();
        send("snapshot", { status: initialStatus, activity: baseline });
        ready = true;
        if (pendingStatuses.length > 0) {
          const queued = pendingStatuses;
          pendingStatuses = [];
          for (const status of queued) send("status", status);
        }

        deltaTimer = setInterval(() => {
          if (closed || deltaBusy) return;
          deltaBusy = true;
          void getActivityData()
            .then((next) => {
              if (closed) return;
              const delta = diffActivity(baseline, next);
              baseline = next;
              if (delta) send("activity_delta", delta);
            })
            .catch((error) => console.error("Activity delta failed:", error))
            .finally(() => {
              deltaBusy = false;
            });
        }, ACTIVITY_DELTA_MS);

        keepaliveTimer = setInterval(() => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(": keep-alive\n\n"));
          } catch {
            close();
          }
        }, KEEPALIVE_MS);
      } catch (error) {
        console.error("Could not open the desk event stream:", error);
        close();
      }
    },
    cancel() {
      cleanup();
    },
  });

  request.signal.addEventListener("abort", () => cleanup(), { once: true });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
