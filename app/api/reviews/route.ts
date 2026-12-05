import { serviceIdentity } from "../../../lib/service-identity";
import { errorResponse, HttpError, sameOrigin } from "../../../lib/storage";
import { reviewRequest } from "../../../lib/validation";
import { weeklyReports, saveWeeklyReport } from "../../../lib/review-service";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const data = await weeklyReports(await serviceIdentity(), new URL(request.url).searchParams.get("week"));
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return errorResponse(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const input = reviewRequest.safeParse(await request.json());
    if (!input.success) throw new HttpError(400, "周报格式不正确");
    return Response.json(await saveWeeklyReport(owner, input.data));
  } catch (e) { return errorResponse(e); }
}
