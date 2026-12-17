import { getDeskRuntime } from "@/lib/server/runtime";
import type { DeskUnit } from "@/lib/desk";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function GET() {
  return Response.json(getDeskRuntime().settingsPayload());
}

const ACTIONS = new Set([
  "refresh",
  "set_unit",
  "save_limits",
  "clear_limits",
  "set_min_here",
  "set_max_here",
  "clear_min",
  "clear_max",
]);

export async function POST(request: Request) {
  const rt = getDeskRuntime();
  try {
    const data = (await request.json()) as Record<string, unknown>;
    const action = data.action as string;

    if (action === "set_unit") {
      if (data.unit !== "cm" && data.unit !== "in") {
        return Response.json({ success: false, error: "Invalid unit." });
      }
    } else if (!ACTIONS.has(action)) {
      return Response.json({ success: false, error: "Unknown action." });
    }

    if (rt.limitsSaveInProgress) {
      return Response.json({ success: false, error: "Height limits are being saved." });
    }

    if (!(await rt.ensureConnected())) {
      return Response.json({ success: false, error: "Could not connect to the desk." });
    }

    if (rt.isHolding()) await rt.stopHold();

    if (action === "refresh") {
      await rt.sendSettingPacket(0x20); // replies 0x20, 0x21, 0x22
      await delay(500);
      return Response.json({ success: true, settings: rt.settingsPayload() });
    }

    if (action === "set_unit") {
      const unit = data.unit as DeskUnit;
      // Explicit payload: 0x00 = centimetres, 0x01 = inches.
      // An empty 0x0E payload toggles the unit on this firmware.
      await rt.sendSettingPacket(0x0e, Buffer.from([unit === "cm" ? 0 : 1]));
      await delay(400);
      rt.unit = unit;
      rt.unitKnown = true;
      // Limit values arrive in tenths of the display unit, so re-read them.
      await delay(1000);
      await rt.sendSettingPacket(0x20);
      await delay(800);
      return Response.json({ success: true, settings: rt.settingsPayload() });
    }

    if (action === "save_limits") {
      const minMm = Number(data.min_mm);
      const maxMm = Number(data.max_mm);
      if (!Number.isFinite(minMm) || !Number.isFinite(maxMm)) {
        return Response.json({ success: false, error: "Enter a minimum and a maximum height." });
      }
      const error = await rt.saveHeightLimits(Math.round(minMm), Math.round(maxMm));
      if (error) {
        return Response.json({ success: false, error, settings: rt.settingsPayload() });
      }
      return Response.json({ success: true, settings: rt.settingsPayload() });
    }

    if (action === "clear_limits") {
      await rt.sendSettingPacket(0x23, Buffer.from([0x01]));
      await delay(150);
      await rt.sendSettingPacket(0x23, Buffer.from([0x02]));
      await delay(400);
      await rt.sendSettingPacket(0x20);
      await delay(500);
      return Response.json({ success: true, settings: rt.settingsPayload() });
    }

    if (action === "set_max_here") {
      await rt.sendSettingPacket(0x21);
    } else if (action === "set_min_here") {
      await rt.sendSettingPacket(0x22);
    } else if (action === "clear_max") {
      await rt.sendSettingPacket(0x23, Buffer.from([0x01]));
    } else if (action === "clear_min") {
      await rt.sendSettingPacket(0x23, Buffer.from([0x02]));
    }

    await delay(400);
    await rt.sendSettingPacket(0x20);
    await delay(500);
    return Response.json({ success: true, settings: rt.settingsPayload() });
  } catch (error) {
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
