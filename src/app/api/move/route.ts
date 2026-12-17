import { getDeskRuntime } from "@/lib/server/runtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const rt = getDeskRuntime();
  try {
    const data = (await request.json()) as { action?: string; direction?: string };

    if (data.action === "stop") {
      await rt.stopHold();
      return Response.json({ success: true });
    }

    if (data.action === "start") {
      if (data.direction !== "up" && data.direction !== "down") {
        return Response.json({ success: false, error: "Invalid direction." });
      }
      if (!(await rt.ensureConnected())) {
        return Response.json({ success: false, error: "Could not connect to the desk." });
      }
      const error = await rt.startHold(data.direction);
      if (error) return Response.json({ success: false, error });
      return Response.json({ success: true });
    }

    if (data.action === "step") {
      if (data.direction !== "up" && data.direction !== "down") {
        return Response.json({ success: false, error: "Invalid direction." });
      }
      if (!(await rt.ensureConnected())) {
        return Response.json({ success: false, error: "Could not connect to the desk." });
      }
      const error = await rt.stepHold(data.direction);
      if (error) return Response.json({ success: false, error });
      return Response.json({ success: true });
    }

    return Response.json({ success: false, error: "Unknown action." });
  } catch (error) {
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
