import {
  getActivityData,
  setSitStandThresholdMm,
} from "@/lib/server/activity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return Response.json(await getActivityData());
}

export async function POST(request: Request) {
  try {
    const data = (await request.json()) as { threshold_mm?: unknown };
    const threshold = data.threshold_mm;
    if (typeof threshold !== "number" || !Number.isFinite(threshold)) {
      return Response.json({ success: false, error: "Enter a height for the Sit / Stand Line." });
    }
    if (threshold < 300 || threshold > 2000) {
      return Response.json({ success: false, error: "The Sit / Stand Line must be between 30 and 200 cm." });
    }
    setSitStandThresholdMm(threshold);
    return Response.json({
      success: true,
      activity: await getActivityData(),
    });
  } catch (error) {
    return Response.json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
