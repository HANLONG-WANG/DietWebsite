import { env } from "cloudflare:workers";
import { serviceIdentity } from "../../../lib/service-identity";
import { errorResponse, HttpError, load, sameOrigin, save } from "../../../lib/storage";
import { dailyReviewRequest, date } from "../../../lib/validation";
import { dailyHash, dailyInputs } from "../../../lib/daily-report";
import { today } from "../../../lib/model";

export const dynamic = "force-dynamic";
const json = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
async function pendingFood(owner: string | null) {
  const rows = await env.DB!.prepare(`SELECT day, COUNT(*) AS count FROM food_photos
    WHERE completed_at IS NULL AND deleting=0 AND (? IS NULL OR owner_id=?) GROUP BY day`).bind(owner, owner).all<{day: string; count: number}>();
  return new Map(rows.results.map(r => [r.day, r.count]));
}
export async function GET(request: Request) {
  try {
    const owner = await serviceIdentity();
    const { state } = await load(owner);
    const pending = await pendingFood(owner);
    const day = new URL(request.url).searchParams.get("day");
    const reviews = state.dailyReviews ?? [];
    if (day !== null) {
      if (!date.safeParse(day).success) throw new HttpError(400, "日期无效");
      return json({ ...dailyInputs(state, day), sourceHash: await dailyHash(state, day),
        pendingFood: pending.get(day) ?? 0, reviews: reviews.filter(r => r.day === day) });
    }
    const now = today();
    const dates = new Set([now, ...Object.keys(state.days), ...pending.keys(), ...state.weights.map(w => w.date), ...reviews.map(r => r.day)]);
    const jobs = [];
    for (const day of [...dates].sort()) {
      if (day > now) continue;
      const pendingRides = (state.days[day]?.rides ?? []).filter(r => !r.result).length;
      if (pending.has(day) || pendingRides) {
        jobs.push({ day, status: "awaiting_recognition" });
      } else {
        const hash = await dailyHash(state, day);
        if (!reviews.some(r => r.day === day && r.sourceHash === hash)) jobs.push({ day, status: "ready" });
      }
    }
    return json({ jobs });
  } catch (e) { return errorResponse(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = dailyReviewRequest.safeParse(await request.json());
    if (!body.success) throw new HttpError(400, "日报格式不正确");
    const { state, revision } = await load(owner);
    const input = body.data;
    const reviews = state.dailyReviews ??= [];
    const existing = reviews.find(r => r.id === input.id);
    if (existing) return json({ review: existing });
    if (state.days[input.day]?.rides?.some(r => !r.result) || input.sourceHash !== await dailyHash(state, input.day))
      throw new HttpError(409, "当天资料已更新，请重新读取");
    const matching = reviews.find(r => r.day === input.day && r.sourceHash === input.sourceHash);
    if (matching) return json({ review: matching });
    const review = { ...input, generatedAt: new Date().toISOString() };
    reviews.push(review);
    await save(owner, state, revision, input.day);
    return json({ review });
  } catch (e) { return errorResponse(e); }
}
