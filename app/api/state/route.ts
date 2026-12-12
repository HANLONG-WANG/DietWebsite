import { owner } from "@/lib/web-journal";
import { errorResponse, load } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const analysis = new URL(request.url).searchParams.get("export") === "analysis";
    const id = await owner(analysis ? request : undefined);
    const { state, photos, revision } = await load(id, analysis);
    if (analysis) {
      return Response.json({ state, photos, revision }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    const { pendingFoodDays = [], ...journal } = state;
    return Response.json(
      { state: journal, pendingDays: pendingFoodDays },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export function PUT() {
  return Response.json({ error: "页面版本已更新，请刷新" }, { status: 410 });
}
