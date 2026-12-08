import type { Day, State } from "./types";

export const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
export const weekday = (date: string) =>
  (new Date(date + "T12:00Z").getUTCDay() + 6) % 7;
export function weeklyPlan(state: Pick<State, "plans">, date: string) {
  const weeks = state.plans?.weeks ?? {};
  const from = Object.keys(weeks)
    .filter((d) => d <= date)
    .sort()
    .at(-1);
  return from ? weeks[from] : null;
}
export function plannedDeficit(state: Pick<State, "plans">, date: string) {
  return (
    state.plans?.dates[date] ?? weeklyPlan(state, date)?.[weekday(date)] ?? null
  );
}
export function historicalIntake(day: Day) {
  if (day.historicalIntake !== undefined) return day.historicalIntake;
  return {
    cycle: 1603,
    double: day.branch === "pork" ? 2075 : 2025,
    transit: 1482,
    yamato: 1458,
    rest: null,
  }[day.mode];
}
export function dayPlan(s: State, day: Day, burn: number) {
  const deficit = plannedDeficit(s, day.date);
  if (deficit !== null)
    return { source: "plan", deficit, intake: burn - deficit } as const;
  if (day.snapshot.model === "weight-adaptive-v1" && !weeklyPlan(s, day.date)) {
    // Frozen intake references used by pre-plan journals, including both lunch variants.
    const intake = historicalIntake(day);
    if (intake === null)
      return {
        source: "historical-burn",
        deficit: null,
        intake: burn,
      } as const;
    return { source: "historical", deficit: burn - intake, intake } as const;
  }
  return { source: "unset", deficit: null, intake: null } as const;
}
