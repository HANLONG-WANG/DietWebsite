import type { ActivityGoals, Day, Mode, State } from "./types";

import { MODES } from "./data";

export const activityModes = Object.keys(MODES) as Mode[];
export const weekday = (date: string) =>
  (new Date(date + "T12:00Z").getUTCDay() + 6) % 7;
function effectiveAt<T>(versions: Record<string, T> | undefined, date: string) {
  if (!versions) return null;
  const from = Object.keys(versions)
    .filter((d) => d <= date)
    .sort()
    .at(-1);
  return from ? versions[from] : null;
}
export function activityPlan(state: State, date: string) {
  return effectiveAt(state.plans?.activities, date);
}
export function activityOn(state: State, date: string) {
  return state.days[date]?.mode ?? state.profile.schedule[weekday(date)];
}
export function defaultDeficit(
  state: State,
  date: string,
  mode = activityOn(state, date),
) {
  const goals = activityPlan(state, date);
  if (goals) return goals[mode];
  return effectiveAt(state.plans?.weeks, date)?.[weekday(date)] ?? null;
}
export function plannedDeficit(
  state: State,
  date: string,
  mode = activityOn(state, date),
) {
  return state.plans?.dates[date] ?? defaultDeficit(state, date, mode);
}
// Only suggest a value when all weekdays assigned to this activity agree.
export function initialActivityGoals(
  state: State,
  date: string,
): ActivityGoals {
  const goals = activityPlan(state, date);
  if (goals) return goals;
  const week = effectiveAt(state.plans?.weeks, date);
  const result = {} as ActivityGoals;
  for (const mode of activityModes) {
    const values = state.profile.schedule.flatMap((m, i) =>
      m === mode ? [week?.[i] ?? null] : [],
    );
    result[mode] =
      values.length && values.every((v) => v === values[0]) ? values[0] : null;
  }
  return result;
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
  const deficit = plannedDeficit(s, day.date, day.mode);
  if (deficit !== null)
    return { source: "plan", deficit, intake: burn - deficit } as const;
  if (
    day.snapshot.model === "weight-adaptive-v1" &&
    !activityPlan(s, day.date) &&
    !effectiveAt(s.plans?.weeks, day.date)
  ) {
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
