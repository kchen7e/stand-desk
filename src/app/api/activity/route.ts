import { getActivityData } from "@/lib/server/activity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return Response.json(await getActivityData());
}
