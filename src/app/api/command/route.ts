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
      return Response.json({ success: false, error: "Unknown command" });
    }

    if (rt.limitsSaveInProgress) {
      if (command === "stop") {
        // Let Stop interrupt a limit-saving move.
        rt.limitsSaveAbort = true;
      } else {
        return Response.json({
          success: false,
          error: "A height-limit save is in progress",
        });
      }
    }

    if (!(await rt.ensureConnected())) {
      return Response.json({
        success: false,
        error: "Could not connect to desk. Make sure it is powered on.",
        needed_connection: true,
      });
    }

    // Any command takes over from an active hold-to-move.
    if (rt.isHolding()) await rt.stopHold();

    // Swap the web-facing sit/stand buttons to match this desk's programmed
    // presets; log the button's intent (not the hardware command).
    const hardwareCommand = WEB_PRESET_SWAP[command] ?? command;
    const logAs = command === "sit" || command === "stand" ? command : undefined;
    const success = await rt.sendDeskCommand(hardwareCommand, logAs);
    return Response.json({ success });
  } catch (error) {
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
