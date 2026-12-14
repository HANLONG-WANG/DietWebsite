import { env } from "cloudflare:workers";
import type { z } from "zod";
import { HttpError, load, insertReview } from "./storage";
import { dailyReviewRequest, reviewRequest, date } from "./validation";
import { dailyHash, dailyInputs } from "./daily-report";
import {
  monday,
  sourceHash,
  summary,
  weekStats,
  weekPredictionComparison,
  trend,
  forecast, forecastErrors,
  addDays,
  today,
} from "./model";
import { reportDay, weekAnalysis, rideIndex } from "./report-analysis";
import { dayIngredients, weekIngredients } from "./ingredient-report";

async function pendingFood(owner: string | null) {
  const rows = await env
    .DB!.prepare(
      `SELECT day, COUNT(*) AS count FROM food_photos
    WHERE completed_at IS NULL AND deleting=0 AND purpose='journal' AND (? IS NULL OR owner_id=?) GROUP BY day`,
    )
    .bind(owner, owner)
    .all<{ day: string; count: number }>();
  return new Map(rows.results.map((r) => [r.day, r.count]));
}
export async function dailyReports(owner: string | null, day: string | null) {
  const { state } = await load(owner);
  const pending = await pendingFood(owner);
  const reviews = state.dailyReviews ?? [];
  if (day !== null) {
    if (!date.safeParse(day).success) throw new HttpError(400, "日期无效");
    return {
      ...dailyInputs(state, day),
      sourceHash: await dailyHash(state, day),
      // Ingredient detail is derived from the entries above, so it stays outside the fingerprint.
      ingredients: dayIngredients(state, day),
      pendingFood: pending.get(day) ?? 0,
      reviews: reviews.filter((r) => r.day === day),
    };
  }
  const now = today();
  const dates = new Set([
    now,
    ...Object.keys(state.days),
    ...pending.keys(),
    ...state.weights.map((w) => w.date),
    ...reviews.map((r) => r.day),
  ]);
  const jobs = [];
  for (const day of [...dates].sort()) {
    if (day > now) continue;
    const pendingRides = (state.days[day]?.rides ?? []).filter(
      (r) => !r.result,
    ).length;
    if (pending.has(day) || pendingRides) {
      jobs.push({ day, status: "awaiting_recognition" });
    } else {
      const hash = await dailyHash(state, day);
      if (!reviews.some((r) => r.day === day && r.sourceHash === hash))
        jobs.push({ day, status: "ready" });
    }
  }
  return { jobs };
}

export async function saveDailyReport(
  owner: string | null,
  input: z.infer<typeof dailyReviewRequest>,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { state, revision } = await load(owner);
    const reviews = (state.dailyReviews ??= []);
    const existing = reviews.find((r) => r.id === input.id);
    if (existing) return { review: existing };
    if (
      state.days[input.day]?.rides?.some((r) => !r.result) ||
      input.sourceHash !== (await dailyHash(state, input.day))
    )
      throw new HttpError(409, "当天资料已更新，请重新读取");
    const matching = reviews.find(
      (r) => r.day === input.day && r.sourceHash === input.sourceHash,
    );
    if (matching) return { review: matching };
    const review = { ...input, generatedAt: new Date().toISOString() };
    if (await insertReview(owner, revision, review)) return { review };
    if ((await pendingFood(owner)).has(input.day))
      throw new HttpError(409, "当天有食品待识别，请重新读取");
  }
  throw new HttpError(503, "记录正在同步，请稍后重试");
}

export async function weeklyReports(owner: string | null, week: string | null) {
  const { state } = await load(owner);
  if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(week) || monday(week) !== week)
    throw new HttpError(400, "请提供周一日期");
  const asOf = addDays(week, 6) < today() ? addDays(week, 6) : today();
  const stats = weekStats(state, week);
  return {
    rideIndex: rideIndex(state,week),
    stats: { ...stats, days: stats.days.map(reportDay), complete: stats.complete.map(reportDay) },
    analysis: weekAnalysis(state, week),
    previousWeek: weekAnalysis(state, addDays(week, -7)),
    ingredients: { week: weekIngredients(state, week), previousWeek: weekIngredients(state, addDays(week, -7)) },
    trend: trend(state, asOf),
    forecast: forecast(state, asOf),
    forecastErrors: forecastErrors(state,asOf),
    predictionComparison: weekPredictionComparison(state, week),
    profile: state.profile,
    sourceHash: await sourceHash(state, week),
    reviews: state.reviews.filter((r) => r.week === week),
  };
}

export async function saveWeeklyReport(
  owner: string | null,
  input: z.infer<typeof reviewRequest>,
) {
  if (monday(input.week) !== input.week)
    throw new HttpError(400, "统计起点必须是周一");
  for (let attempt = 0; attempt < 4; attempt++) {
    const { state, revision } = await load(owner);
    const existing = state.reviews.find((r) => r.id === input.id);
    if (existing) return { review: existing, revision };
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
    if (await insertReview(owner, revision, review))
      return { review, revision: revision + 1 };
  }
  throw new HttpError(503, "资料正在更新，请重试");
}
