import type { Day, State } from "./types";
import { plannedDeficit } from "./energy-plan";
import { monday, sourceJson } from "./model";

export const lockedDayMessage = (day: string) =>
  `${day} 已记全。请先点击「重新编辑」再修改当天记录。`;

function protectedDay(day: Day) {
  return { ...day, rides: undefined, updatedAt: undefined };
}

// Full backup imports must preserve previously locked dates.
// Recognition and report writers use their own endpoints.
export function changedLockedDay(current: State, next: State): string | undefined {
  const locked = Object.values(current.days).filter(day => day.complete);
  for (const day of locked) {
    const after = next.days[day.date];
    if (plannedDeficit(current,day.date) !== plannedDeficit(next,day.date)) return day.date;
    if (!after || sourceJson(protectedDay(day)) !== sourceJson(protectedDay(after))) return day.date;
  }
  const dates = new Set(locked.map(day => day.date));
  const weights = (s: State) => new Map(s.weights.filter(w => dates.has(w.date)).map(w => [w.date, w]));
  const oldWeights = weights(current), newWeights = weights(next);
  for (const date of dates) {
    if (sourceJson(oldWeights.get(date)) !== sourceJson(newWeights.get(date))) return date;
  }
  const weeks = new Map(locked.map(day => [monday(day.date), day.date]));
  for (const date of dates) {
    const daily = (s: State) => (s.dailyReviews ?? []).filter(r => r.day === date);
    if (sourceJson(daily(current)) !== sourceJson(daily(next))) return date;
  }
  for (const [week, date] of weeks) {
    const weekly = (s: State) => s.reviews.filter(r => r.week === week);
    if (sourceJson(weekly(current)) !== sourceJson(weekly(next))) return date;
  }
}
