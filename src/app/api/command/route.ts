import { getDeskRuntime } from "@/lib/server/runtime";
import { COMMAND_PACKETS, WEB_PRESET_SWAP } from "@/lib/server/protocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_COMMANDS = new Set(Object.keys(COMMAND_PACKETS));

export async function POST(request: Request) {
  const rt = getDeskRuntime();
  try {
    const data = (await request.json()) as { command?: string };
    const command = data.command;

    if (typeof command !== "string" || !ALLOWED_COMMANDS.has(command)) {
      return Response.json({ success: false, error: "Unknown command." });
    }

    if (rt.limitsSaveInProgress) {
      if (command === "stop") {
        // Let Stop interrupt a limit-saving move.
        rt.limitsSaveAbort = true;
      } else {
        return Response.json({
          success: false,
          error: "Height limits are being saved.",
        });
      }
    }

    if (!(await rt.ensureConnected())) {
      return Response.json({
        success: false,
        error: "Could not connect to the desk. Make sure it is powered on.",
        needed_connection: true,
      });
    }

    // Any command takes over from an active hold-to-move.
    if (rt.isHolding()) await rt.stopHold();

    // Legacy single-shot preset commands remain available over the API; they
    // are not activity events anymore (activity comes from height samples).
    const hardwareCommand = WEB_PRESET_SWAP[command] ?? command;
    const success = await rt.sendDeskCommand(hardwareCommand);
    return Response.json({ success });
  } catch (error) {
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
