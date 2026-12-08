import { owner } from "@/lib/web-journal";
import { errorResponse, load } from "@/lib/storage";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const id = await owner();
    const { state } = await load(id);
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
