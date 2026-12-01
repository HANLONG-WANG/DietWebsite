import { serviceIdentity } from "../../../lib/service-identity";
import {
  load,
  save,
  errorResponse,
  HttpError,
  sameOrigin,
} from "../../../lib/storage";
import { reviewRequest } from "../../../lib/validation";
import {
  monday,
  sourceHash,
  summary,
  weekStats,
  weekPredictionComparison,
  trend,
  forecast,
  addDays,
  today,
} from "../../../lib/model";
import { weekAnalysis } from "../../../lib/report-analysis";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const id = await serviceIdentity();
    const { state } = await load(id);
    const week = new URL(request.url).searchParams.get("week");
    if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(week) || monday(week) !== week)
      throw new HttpError(400, "请提供周一日期");
    const asOf = addDays(week, 6) < today() ? addDays(week, 6) : today();
    return Response.json(
      {
        stats: weekStats(state, week),
        analysis: weekAnalysis(state, week),
        previousWeek: weekAnalysis(state, addDays(week, -7)),
        trend: trend(state, asOf),
        forecast: forecast(state, asOf),
        predictionComparison: weekPredictionComparison(state, week),
        profile: state.profile,
        sourceHash: await sourceHash(state, week),
        reviews: state.reviews.filter((r) => r.week === week),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = reviewRequest.safeParse(await request.json());
    if (!body.success) throw new HttpError(400, "周报格式不正确");
    const input = body.data;
    if (monday(input.week) !== input.week)
      throw new HttpError(400, "统计起点必须是周一");
    const { state, revision } = await load(owner);
    const existing = state.reviews.find((r) => r.id === input.id);
    if (existing) return Response.json({ review: existing, revision });
    const hash = await sourceHash(state, input.week);
    if (input.sections && input.sourceHash !== hash)
      throw new HttpError(409, "记录已改变，请重新读取后评价");
    let review = await summary(state, input.week);
    review.id = input.id;
    if (input.sections) {
      review = {
        ...review,
        kind: "ai",
        title: input.title ?? "每周减脂复盘",
        sections: input.sections,
      };
    } else if (!owner)
      throw new HttpError(400, "每周服务必须提供完整评价与来源摘要");
    state.reviews.push(review);
    const saved = await save(owner, state, revision);
    return Response.json({ review, revision: saved.revision });
  } catch (e) {
    return errorResponse(e);
  }
}
