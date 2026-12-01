import type { State, Day, Snapshot, Mode, Entry, Review, Ride, RideResult } from "./types";
import { MODES, MODEL, template } from "./data";
export const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const addDays = (date: string, n: number) =>
  new Date(Date.parse(date + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const distance = (a: string, b: string) =>
  (Date.parse(b) - Date.parse(a)) / 86400000;
export const monday = (date: string) =>
  addDays(date, -((new Date(date + "T12:00Z").getUTCDay() + 6) % 7));
export const round = (v: number) => Math.round(v);
export function totals(entries: Entry[]) {
  return {
    kcal: entries.reduce((n, e) => n + e.kcal, 0),
    protein: entries.reduce((n, e) => n + (e.protein ?? 0), 0),
    fat: entries.reduce((n, e) => n + (e.fat ?? 0), 0),
    carbs: entries.reduce((n, e) => n + (e.carbs ?? 0), 0),
    unknown: entries.some(
      (e) => e.protein === null || e.fat === null || e.carbs === null,
    ),
  };
}
export const resting = (s: Snapshot) =>
  10 * s.weight + 6.25 * s.height - 5 * s.age + (s.sex === "male" ? 5 : -161);
export function rideTotals(rides: Ride[]) {
  function metric(key: Exclude<keyof RideResult, "description">) {
    const values = rides.flatMap(r => r.result?.[key] == null ? [] : [r.result[key]]);
    return { total: values.length ? values.reduce((a, b) => a + b, 0) : null, count: values.length };
  }
  return { count: rides.length, pending: rides.filter(r => !r.result).length,
    distanceKm: metric("distanceKm"), minutes: metric("minutes"), ascentM: metric("ascentM"), activeKcal: metric("activeKcal") };
}
export function cyclingEnergy(day: Day, weight = day.snapshot.weight) {
  if (day.activity.cycling !== null)
    return { source: "manual", kcal: day.activity.cycling * weight / 105 };
  const rides = day.rides ?? [];
  if (rides.length && rides.every(r => r.result?.activeKcal != null)) {
    const kcal = rides.reduce((sum, r) => sum + r.result!.activeKcal!, 0);
    return { source: "device", kcal: kcal * weight / day.snapshot.weight };
  }
  return { source: "model", kcal: MODES[day.mode].cycling * weight / 105 };
}
export function expenditure(
  day: Day,
  weight = day.snapshot.weight,
  correction = day.snapshot.correction,
) {
  const m = MODES[day.mode];
  const cycling = cyclingEnergy(day, weight);
  const activity =
    day.mode === "yamato"
      ? 250 + (300 * (day.activity.workHours ?? 5)) / 5
      : m.activity;
  return (
    resting({ ...day.snapshot, weight }) +
    ((activity + day.activity.extra) * weight) / 105 + cycling.kcal +
    correction
  );
}
export function trend(state: State, asOf = today()) {
  const rows = state.weights
    .filter((w) => w.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));
  let smooth = state.profile.initialWeight;
  let previous = state.profile.startDate;
  return rows.map((w, i) => {
    const alpha =
      i === 0 ? 1 : 1 - Math.exp(-Math.max(1, distance(previous, w.date)) / 7);
    smooth += alpha * (w.kg - smooth);
    previous = w.date;
    return { ...w, trend: smooth };
  });
}
export function currentWeight(s: State, date = today()) {
  return trend(s, date).at(-1)?.trend ?? s.profile.initialWeight;
}
export function calibration(s: State, asOf = today()) {
  if (!s.profile.calibration) return { value: 0, reason: "已关闭自动校准" };
  const start = addDays(asOf, -28);
  const weights = trend(s, asOf).filter((w) => w.date >= start);
  const days = Object.values(s.days).filter(
    (d) => d.date >= start && d.date < asOf && d.complete,
  );
  if (
    weights.length < 6 ||
    distance(weights[0].date, weights.at(-1)!.date) < 21 ||
    days.length < 21
  )
    return {
      value: 0,
      reason: "需要 28 天内至少 21 天完整记录、6 次称重，且称重跨度至少 21 天",
    };
  const first = weights[0],
    last = weights.at(-1)!;
  const span = distance(first.date, last.date);
  const selected = days.filter(
    (d) => d.date >= first.date && d.date < last.date,
  );
  if (selected.length / span < 0.8)
    return { value: 0, reason: "称重区间的完整记录不足 80%，暂不校准" };
  const estimated =
    selected.reduce(
      (n, d) =>
        n + expenditure(d, d.snapshot.weight, 0) - totals(d.entries).kcal,
      0,
    ) / selected.length;
  const observed = ((first.trend - last.trend) * 7700) / span;
  return {
    value: Math.max(-200, Math.min(200, (observed - estimated) * 0.35)),
    reason: "根据完整记录与体重趋势保守校准，调整上限 ±200 kcal／日",
  };
}
export function makeDay(s: State, date: string): Day {
  return {
    date,
    mode: s.profile.schedule[(new Date(date + "T12:00Z").getUTCDay() + 6) % 7],
    branch: "fish",
    entries: [],
    complete: false,
    activity: { cycling: null, workHours: null, extra: 0 },
    note: "",
    sleep: null,
    feeling: "",
    snapshot: {
      weight: currentWeight(s, date),
      height: s.profile.height,
      age: s.profile.age,
      sex: s.profile.sex,
      correction: calibration(s, date).value,
      model: MODEL,
    },
    updatedAt: new Date().toISOString(),
  };
}
export function forecast(s: State, asOf = today()) {
  const recent = Object.values(s.days).filter(
    (d) => d.complete && d.date >= addDays(asOf, -28) && d.date <= asOf,
  );
  const points = trend(s, asOf);
  const actualReady = recent.length >= 7;
  const correction = calibration(s, asOf);
  const start = currentWeight(s, asOf);
  const base = makeDay(s, asOf);
  function simulate(kind: "actual" | "plan", uncertainty = 0) {
    let kg = start;
    let reached: number | null = kg < s.profile.target ? 0 : null;
    const rows: { date: string; kg: number }[] = [{ date: asOf, kg }];
    for (let i = 1; i <= 365; i++) {
      const date = addDays(asOf, i);
      let burn = 0,
        intake = 0;
      if (kind === "actual") {
        for (const d of recent) {
          burn += expenditure({ ...d, snapshot: { ...base.snapshot, weight: d.snapshot.weight } }, kg, correction.value);
          intake += totals(d.entries).kcal;
        }
        burn /= recent.length;
        intake /= recent.length;
      } else {
        const mode =
          s.profile.schedule[(new Date(date + "T12:00Z").getUTCDay() + 6) % 7];
        if (mode === "rest") return null;
        const d = { ...base, mode };
        burn = expenditure(d, kg, correction.value);
        intake = totals(template(mode)).kcal;
      }
      // Scenario model: expenditure changes daily with predicted weight; uncertainty is not a clinical confidence interval.
      kg -= (burn * (1 + uncertainty) - intake) / 7700;
      if (reached === null && kg < s.profile.target) reached = i;
      if (i % 7 === 0 || i === 365) rows.push({ date, kg });
    }
    return { rows, reached };
  }
  const actual = actualReady ? simulate("actual") : null,
    plan = simulate("plan");
  const uncertainty = points.length >= 6 && recent.length >= 21 ? 0.1 : 0.2;
  return {
    actual,
    plan,
    low: actualReady ? simulate("actual", uncertainty) : null,
    high: actualReady ? simulate("actual", -uncertainty) : null,
    recent: recent.length,
    points: points.length,
    correction,
    uncertainty,
    start,
  };
}
export function weekStats(s: State, week: string) {
  const end = addDays(week, 6),
    days = Object.values(s.days).filter((d) => d.date >= week && d.date <= end),
    complete = days.filter((d) => d.complete),
    weights = s.weights
      .filter((w) => w.date >= week && w.date <= end)
      .sort((a, b) => a.date.localeCompare(b.date));
  return {
    week,
    end,
    days,
    complete,
    cycling: {
      daily: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(week, i), day = s.days[date];
        return { date, ...rideTotals(day?.rides ?? []), energy: day ? cyclingEnergy(day) : null };
      }),
      totals: rideTotals(days.flatMap(d => d.rides ?? [])),
    },
    weights,
    avg: complete.length
      ? complete.reduce((n, d) => n + totals(d.entries).kcal, 0) /
        complete.length
      : null,
    deficit: complete.reduce(
      (n, d) => n + expenditure(d) - totals(d.entries).kcal,
      0,
    ),
    protein: complete.length
      ? complete.reduce((n, d) => n + totals(d.entries).protein, 0) /
        complete.length
      : null,
    unknown: complete.some((d) => totals(d.entries).unknown),
  };
}
export function weekPredictionComparison(s: State, week: string) {
  const last = weekStats(s, week).weights.at(-1);
  if (!last) return null;
  const baseline = addDays(last.date, -7);
  if (!s.weights.some(w => w.date <= baseline)) return null;
  const prediction = forecast(s, baseline).actual?.rows.find(row => row.date === last.date);
  return prediction ? { baseline, date: last.date, projectedKg: prediction.kg,
    measuredKg: last.kg, differenceKg: last.kg - prediction.kg } : null;
}
// A validated import or browser save may reorder object fields without changing the report.
export function sourceJson(input: unknown) {
  return JSON.stringify(input, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
      : value);
}
export function sourceData(s: State, week: string) {
  const w = weekStats(s, week);
  return sourceJson({
    analysisVersion: 2,
    days: w.days.sort((a, b) => a.date.localeCompare(b.date)),
    weights: s.weights.filter((x) => x.date <= w.end).sort((a,b) => a.date.localeCompare(b.date)),
    contextDays: Object.values(s.days).filter((d) => d.date >= addDays(week, -35) && d.date <= w.end).sort((a,b) => a.date.localeCompare(b.date)),
    profile: s.profile,
  });
}
export async function sourceHash(s: State, week: string) {
  return digestText(sourceData(s, week));
}
export async function digestText(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function summary(s: State, week: string): Promise<Review> {
  const w = weekStats(s, week);
  const modes = Object.entries(MODES)
    .map(
      ([id, m]) =>
        `${m.short} ${w.days.filter((d) => d.mode === id).length} 天`,
    )
    .join("；");
  return {
    id: crypto.randomUUID(),
    week,
    generatedAt: new Date().toISOString(),
    sourceHash: await sourceHash(s, week),
    kind: "summary",
    title: "每周记录小结",
    sections: [
      {
        title: "记录完整度",
        text: `完整记录 ${w.complete.length}/7 天，部分记录 ${w.days.length - w.complete.length} 天，未记录 ${7 - w.days.length} 天。`,
      },
      {
        title: "饮食与活动",
        text:
          w.avg === null
            ? "还没有完整日记录，暂不计算平均摄入和累计缺口。"
            : `完整日平均摄入 ${round(w.avg)} kcal，已知蛋白质平均 ${round(w.protein!)} g${w.unknown ? "（部分营养未知）" : ""}。估计累计缺口 ${round(w.deficit)} kcal。${modes}。`,
      },
      {
        title: "骑行记录",
        text: w.cycling.totals.count
          ? [`本周记录 ${w.cycling.totals.count} 次骑行`,
              ...(["distanceKm", "minutes", "ascentM"] as const).flatMap((key, i) => {
                const metric = w.cycling.totals[key];
                return metric.total === null ? [] : [`${metric.count} 次合计 ${Number(metric.total.toFixed(1))} ${["km", "分钟", "m 爬升"][i]}`];
              })].join("，") + "。"
          : "本周没有上传骑行记录。",
      },
      {
        title: "体重观察",
        text:
          w.weights.length >= 2
            ? `本周 ${w.weights.length} 次称重，首末相差 ${(w.weights.at(-1)!.kg - w.weights[0].kg).toFixed(1)} kg。`
            : `本周称重 ${w.weights.length} 次。`,
      },
      {
        title: "下周的小行动",
        text: `${w.complete.length < 5 ? "先把漏记餐次补齐，再判断缺口；" : "继续保留实际替换和加餐记录；"}每周在相近条件下称重几次。${w.complete.some((d) => expenditure(d) - totals(d.entries).kcal > 1000) ? "有完整日的估计缺口超过 1,000 kcal，下周同步记录这些日子的饥饿感与恢复情况。" : "把饥饿、疲劳或睡眠变化记在当天备注中。"}`,
      },
    ],
  };
}
