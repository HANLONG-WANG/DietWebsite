import type { Day, Entry, Meal, MealTime } from "./types";

const tokyoClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const localClock = (date: Date) => tokyoClock.format(date);

export function recordedMealTime(day: string, meal: Meal, now = new Date()): MealTime | undefined {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo" }).format(now);
  if (day !== date || meal === "snack") return;
  const time = localClock(now);
  const [start, end] = { breakfast: [5, 11], lunch: [11, 16], dinner: [17, 22] }[meal];
  const hour = Number(time.slice(0, 2));
  if (hour >= start && hour < end) return { time, source: "recorded" };
}

export const groupOf = (e: Entry) => e.mealGroup ?? e.meal;

export function manualMeal(day: Day, meal: Meal, group: string) {
  const existing = meal !== "snack" && day.entries.find(e => e.meal === meal);
  if (existing) return { mealGroup: groupOf(existing), mealTime: existing.mealTime };
  return { mealGroup: meal === "snack" ? group : meal, mealTime: recordedMealTime(day.date, meal) };
}
