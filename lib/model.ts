import type {
  State,
  Day,
  Entry,
  Review,
  Ride,
} from "./types";
import { MODES, MODEL } from "./data";
import { dayPlan, plannedDeficit, weekday } from "./energy-plan";
import { today, addDays, distance, monday } from "./dates";
export { today, addDays, distance, monday };
import { weeklyLoad, loadLine } from "./cycling-evidence";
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
import { resting, rideEnergy } from "./ride-energy";
export { resting };
export function rideTotals(rides: Ride[]) {
  function metric(key: "distanceKm" | "minutes" | "ascentM" | "activeKcal") {
    const values = rides.flatMap((r) =>
      r.result?.[key] == null ? [] : [r.result[key]],
    );
    return {
      total: values.length ? values.reduce((a, b) => a + b, 0) : null,
      count: values.length,
    };
  }
  const energies = rides.map(rideEnergy).filter(e => e !== null);
  return {
    count: rides.length,
    pending: rides.filter((r) => !r.result).length,
    distanceKm: metric("distanceKm"),
    minutes: metric("minutes"),
    ascentM: metric("ascentM"),
    activeKcal: metric("activeKcal"),
    effectiveKcal: { count: energies.length, total: energies.length ? energies.reduce((sum, e) => sum + e.kcal, 0) : null },
  };
}
export function cyclingEnergy(day: Day, weight = day.snapshot.weight) {
  if (day.activity.cycling !== null)
    return { source: "manual", kcal: (day.activity.cycling * weight) / 105 };
  const rides = (day.rides ?? []).filter((r) => !r.deleting);
  const energies = rides.map(rideEnergy).filter(e => e !== null);
  if (rides.length && energies.length === rides.length) {
    const sources = new Set(energies.map(e => e.source));
    const source = sources.size > 1 ? "mixed" : energies[0].source;
    return { source, kcal: energies.reduce((sum, e) => sum + e.kcal, 0) * weight / day.snapshot.weight };
  }
  return { source: rides.length ? "incomplete" : "model", kcal: (MODES[day.mode].cycling * weight) / 105 };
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
    ((activity + day.activity.extra) * weight) / 105 +
    cycling.kcal +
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
export function usableDay(s: State, d: Day) {
  return (
    d.complete &&
    d.entries.length > 0 &&
    !s.pendingFoodDays?.includes(d.date) &&
    !(d.rides ?? []).some(
      (r) =>
        !r.deleting &&
        (!r.result ||
          (!rideEnergy(r) && d.activity.cycling === null)),
    )
  );
}

// Fit against elapsed days so irregular weigh-in intervals retain their meaning.
function weightFit(points: { date: string; kg: number }[], date: string) {
  if (points.length < 2) return null;
  const xs = points.map((p) => distance(date, p.date));
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = points.reduce((sum, p) => sum + p.kg, 0) / points.length;
  const spread = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0);
  if (!spread) return null;
  const slope =
    points.reduce((sum, p, i) => sum + (xs[i] - meanX) * (p.kg - meanY), 0) /
    spread;
  return { slope, kg: meanY - slope * meanX };
}
const calibrationMinimum = "跳过首次称重起的 7 天；需要 28 天内至少 21 天完整记录、6 次称重，且称重跨度至少 21 天";
const calibrationCoverage = "称重区间的完整记录不足 80%，暂不校准";

function calibrationWindow(
  end: string, weights: State["weights"], deficits: Map<string, number>,
): { target: number } | { reason: string } {
  const first = weights[0], last = weights.at(-1);
  if (weights.length < 6 || !last || distance(first.date, last.date) < 21)
    return { reason: calibrationMinimum };
  let usable = 0, selected = 0, total = 0;
  for (let i = 1; i <= 28; i++) {
    const date = addDays(end, -i);
    const deficit = deficits.get(date);
    if (deficit === undefined) continue;
    usable++;
    if (date >= first.date && date < last.date) {
      selected++;
      total += deficit;
    }
  }
  if (usable < 21) return { reason: calibrationMinimum };
  if (selected / distance(first.date, last.date) < 0.8) return { reason: calibrationCoverage };
  return { target: -weightFit(weights, end)!.slope * 7700 - total / selected };
}

export function calibration(s: State, asOf = today()) {
  if (!s.profile.calibration) return { value: 0, reason: "已关闭自动校准" };
  const measured = s.weights.filter(w => w.date <= asOf && w.date >= s.profile.startDate)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!measured.length) return { value: 0, reason: calibrationMinimum };
  const stableStart = addDays(measured[0].date, 7);
  const weights = measured.filter(w => w.date >= stableStart);
  const deficits = new Map<string, number>();
  for (const d of Object.values(s.days)) {
    if (d.date < asOf && usableDay(s, d))
      deficits.set(d.date, expenditure(d, d.snapshot.weight, 0) - totals(d.entries).kcal);
  }
  const start = addDays(asOf, -28);
  const current = calibrationWindow(asOf, weights.filter(w => w.date >= start), deficits);
  if ("reason" in current) return { value: 0, reason: current.reason };

  // Space corrections seven days apart. Intervening weigh-ins still enter the fit.
  let value = 0, first = 0;
  let nextCorrectionDate: string | null = null;
  for (let i = 0; i < weights.length; i++) {
    const end = weights[i].date;
    if (nextCorrectionDate && end < nextCorrectionDate) continue;
    const start = addDays(end, -28);
    while (weights[first].date < start) first++;
    const sample = end === asOf ? current : calibrationWindow(end, weights.slice(first, i + 1), deficits);
    if ("reason" in sample) continue;
    value = Math.max(-200, Math.min(200, value + 0.35 * (sample.target - value)));
    nextCorrectionDate = addDays(end, 7);
  }
  return { value, reason: nextCorrectionDate ? "每隔至少 7 天对剩余偏差保守校准 35%，调整上限 ±200 kcal／日" : "等待下一次有效称重更新校准" };
}
export function makeDay(s: State, date: string): Day {
  return {
    date,
    mode: s.profile.schedule[(new Date(date + "T12:00Z").getUTCDay() + 6) % 7],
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
function habits(s: State, asOf: string) {
  const recent = Object.values(s.days).filter(
    (d) => usableDay(s, d) && d.date >= addDays(asOf, -27) && d.date <= asOf,
  );
  const points = trend(s, asOf).filter((w) => w.date >= addDays(asOf, -27));
  const last = points.at(-1);
  const anchored =
    last &&
    distance(last.date, asOf) <= 7 &&
    points.length >= 2 &&
    distance(points[0].date, last.date) >= 7;
  const start = anchored ? weightFit(points, asOf)!.kg : currentWeight(s, asOf);
  const correction = calibration(s, asOf);
  const uncertainty = recent.length >= 21 && points.length >= 6 ? 0.1 : 0.2;
  // Each activity term is linear in body weight. Average its slope once per scenario.
  const intake =
    recent.reduce((sum, d) => sum + totals(d.entries).kcal, 0) /
    (recent.length || 1);
  const meanBurn = (kg: number) =>
    recent.reduce(
      (sum, d) =>
        sum +
        expenditure(
          {
            ...d,
            snapshot: {
              ...d.snapshot,
              age: s.profile.age,
              height: s.profile.height,
              sex: s.profile.sex,
            },
          },
          kg,
          correction.value,
        ),
      0,
    ) / (recent.length || 1);
  const base = meanBurn(start),
    slope = meanBurn(start + 1) - base;
  function simulate(variation: number, horizon: number) {
    if (!anchored || recent.length < 7) return null;
    let kg = start,
      reached: number | null = kg < s.profile.target ? 0 : null;
    const rows = [{ date: asOf, kg }];
    for (let i = 1; i <= horizon; i++) {
      const burn = base + slope * (kg - start);
      kg -= (burn * (1 + variation) - intake) / 7700;
      if (kg < s.profile.target && reached === null) reached = i;
      if (i % 7 === 0 || i === horizon)
        rows.push({ date: addDays(asOf, i), kg });
    }
    return { rows, reached };
  }
  return {
    simulate,
    start,
    correction,
    uncertainty,
    recent: recent.length,
    points: points.length,
    anchored: Boolean(anchored),
  };
}
function planCurve(s: State, asOf: string) {
  const first = [
    ...Object.keys(s.plans?.activities ?? {}),
    ...Object.keys(s.plans?.weeks ?? {}),
    ...Object.keys(s.plans?.dates ?? {}),
  ]
    .filter((d) => d <= asOf)
    .sort()[0];
  if (!first) return null;
  // A missing daily target breaks the projection. Resume from the available trend at
  // the next planned historical date; future days need an unbroken chain of targets.
  let kg: number | null = null,
    reached: number | null = null;
  const rows: { date: string; kg: number }[] = [];
  const finish = addDays(asOf, 365);
  const base = makeDay(s, asOf);
  for (let date = first; date <= finish; date = addDays(date, 1)) {
    const deficit = plannedDeficit(s, date);
    if (deficit === null) {
      if (date >= asOf) break;
      kg = null;
      continue;
    }
    if (kg === null) {
      kg = currentWeight(s, date);
      rows.push({ date, kg });
    }
    if (date >= asOf) {
      if (kg < s.profile.target) {
        reached = distance(asOf, date);
        break;
      }
      const activity = s.days[date] ?? {
        ...base,
        mode: s.profile.schedule[weekday(date)],
      };
      if (deficit >= expenditure(activity, kg)) break;
    }
    kg -= deficit / 7700;
    if (date < finish) rows.push({ date: addDays(date, 1), kg });
  }
  return rows.length ? { rows, reached } : null;
}
export function forecast(s: State, asOf = today()) {
  const { simulate, ...basis } = habits(s, asOf);
  return {
    ...basis,
    plan: planCurve(s, asOf),
    actual: simulate(0, 365),
    low: simulate(basis.uncertainty, 365),
    high: simulate(-basis.uncertainty, 365),
  };
}
export function forecastErrors(s: State, asOf = today()) {
  const history = trend(s, asOf);
  const points = history.filter((p) => p.date >= addDays(asOf, -90)).reverse();
  return [7, 28].map((horizon) => {
    const errors: number[] = [];
    let previous: string | undefined;
    for (const end of points) {
      if (previous && distance(end.date, previous) < 7) continue;
      const baseline = addDays(end.date, -horizon);
      const projected = habits(s, baseline).simulate(0, horizon)?.rows.at(-1);
      if (!projected) continue;
      // Assess against a trend fitted using only measurements through the end date.
      const actual = weightFit(
        history.filter(
          (p) => p.date <= end.date && p.date >= addDays(end.date, -27),
        ),
        end.date,
      );
      if (!actual) continue;
      errors.push(projected.kg - actual.kg);
      previous = end.date;
    }
    return {
      horizon,
      count: errors.length,
      mae: errors.length
        ? errors.reduce((n, e) => n + Math.abs(e), 0) / errors.length
        : null,
      bias: errors.length
        ? errors.reduce((n, e) => n + e, 0) / errors.length
        : null,
    };
  });
}
export function weekStats(s: State, week: string) {
  const end = addDays(week, 6),
    days = Object.values(s.days).filter((d) => d.date >= week && d.date <= end),
    complete = days.filter((d) => usableDay(s, d)),
    weights = s.weights
      .filter((w) => w.date >= week && w.date <= end)
      .sort((a, b) => a.date.localeCompare(b.date));
  const comparable = complete.flatMap((d) => {
    const burn = expenditure(d),
      plan = dayPlan(s, d, burn);
    return plan.deficit === null
      ? []
      : [{ target: plan.deficit, actual: burn - totals(d.entries).kcal }];
  });
  return {
    planComparison: comparable.length
      ? {
          days: comparable.length,
          planned: comparable.reduce((sum, d) => sum + d.target, 0),
          actual: comparable.reduce((sum, d) => sum + d.actual, 0),
        }
      : null,
    week,
    end,
    days,
    complete,
    cycling: {
      daily: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(week, i),
          day = s.days[date];
        return {
          date,
          ...rideTotals(day?.rides ?? []),
          energy: day ? cyclingEnergy(day) : null,
        };
      }),
      totals: rideTotals(days.flatMap((d) => d.rides ?? [])),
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
  if (!s.weights.some((w) => w.date <= baseline)) return null;
  const prediction = habits(s, baseline)
    .simulate(0, 7)
    ?.rows.find((row) => row.date === last.date);
  return prediction
    ? {
        baseline,
        date: last.date,
        projectedKg: prediction.kg,
        measuredKg: last.kg,
        differenceKg: last.kg - prediction.kg,
      }
    : null;
}
// A validated import or day update may reorder object fields without changing the report.
export function sourceJson(input: unknown) {
  return JSON.stringify(input, (_, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
}
export function sourceData(s: State, week: string) {
  const w = weekStats(s, week);
  const dailyGoals = Array.from({ length: 7 }, (_, i) =>
    plannedDeficit(s, addDays(week, i)),
  );
  const pending = (s.pendingFoodDays ?? [])
    .filter((d) => d >= week && d <= w.end)
    .sort();
  return sourceJson({
    dailyGoals: dailyGoals.some((kcal) => kcal !== null)
      ? dailyGoals
      : undefined,
    pending: pending.length ? pending : undefined,
    olderRideSources: w.days.some(d => d.rides?.some(r => !r.deleting)) ? Object.values(s.days)
      .filter(d => d.date < addDays(week,-35) && d.rides?.some(r => !r.deleting))
      .sort((a,b) => a.date.localeCompare(b.date))
      .map(d => [d.date,d.updatedAt,s.days[addDays(d.date,-1)]?.updatedAt]) : undefined,
    analysisVersion: 2,
    days: w.days.sort((a, b) => a.date.localeCompare(b.date)),
    weights: s.weights
      .filter((x) => x.date <= w.end)
      .sort((a, b) => a.date.localeCompare(b.date)),
    contextDays: Object.values(s.days)
      .filter((d) => d.date >= addDays(week, -35) && d.date <= w.end)
      .sort((a, b) => a.date.localeCompare(b.date)),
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
            : `完整日平均摄入 ${round(w.avg)} kcal，已知蛋白质平均 ${round(w.protein!)} g${w.unknown ? "（部分营养未知）" : ""}。估计累计缺口 ${round(w.deficit)} kcal。${w.planComparison ? `其中 ${w.planComparison.days} 个可比较日的计划缺口合计 ${round(w.planComparison.planned)} kcal，估计实际缺口 ${round(w.planComparison.actual)} kcal。` : ""}${modes}。`,
      },
      {
        title: "骑行负荷",
        text: loadLine(weeklyLoad(s, week)),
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
