import type { MealTime } from "./types";

const tokyoClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const localClock = (date: Date) => tokyoClock.format(date);

export function recordedMealTime(now = new Date()): MealTime {
  return { time: localClock(now), source: "recorded" };
}
