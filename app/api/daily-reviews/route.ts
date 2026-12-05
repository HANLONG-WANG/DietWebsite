import { serviceIdentity } from "../../../lib/service-identity";
import { errorResponse, HttpError, sameOrigin } from "../../../lib/storage";
import { dailyReviewRequest } from "../../../lib/validation";
import { dailyReports, saveDailyReport } from "../../../lib/review-service";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const data = await dailyReports(await serviceIdentity(), new URL(request.url).searchParams.get("day"));
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return errorResponse(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const input = dailyReviewRequest.safeParse(await request.json());
    if (!input.success) throw new HttpError(400, "日报格式不正确");
    return Response.json(await saveDailyReport(owner, input.data), { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) { return errorResponse(e); }
}
