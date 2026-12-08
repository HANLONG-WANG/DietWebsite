import { env } from "cloudflare:workers";
import { owner } from "@/lib/web-journal";
import { errorResponse, load } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const id = await owner();
    const { state } = await load(id);
    const rows = await env
      .DB!.prepare(
        "SELECT DISTINCT day FROM food_photos WHERE owner_id=? AND completed_at IS NULL AND deleting=0",
      )
      .bind(id)
      .all<{ day: string }>();
    return Response.json(
      { state, pendingDays: rows.results.map((r) => r.day) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export function PUT() {
  return Response.json({ error: "页面版本已更新，请刷新" }, { status: 410 });
}
