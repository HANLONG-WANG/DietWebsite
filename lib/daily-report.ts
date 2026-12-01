import type { State } from "./types";
import { cyclingEnergy, digestText, expenditure, rideTotals, sourceJson, totals, trend } from "./model";

import { nutrition, ridingDay, ridingHistory } from "./report-analysis";

export function dailyInputs(s: State, day: string) {
  const record = s.days[day] ?? null;
  const intake = record?.entries.length ? totals(record.entries) : null;
  const deficit = record?.complete && intake ? expenditure(record) - intake.kcal : null;
  return { day, record, weight: s.weights.find(w => w.date === day) ?? null,
    target: s.profile.target, intake,
    cycling: rideTotals(record?.rides ?? []), cyclingEnergy: record ? cyclingEnergy(record) : null,
    expenditure: record ? expenditure(record) : null,
    nutrition: nutrition(record?.entries ?? []),
    ridingDay: record ? ridingDay(record) : null,
    ridingHistory: record?.rides?.some(r => !r.deleting) ? ridingHistory(s, day) : [],
    weightTrend: trend(s, day).slice(-7),
    deficit, fatEquivalentKg: deficit === null ? null : deficit / 7700 };
}
export function dailyHash(s: State, day: string) {
  const input = dailyInputs(s, day);
  const comparisonText = input.ridingHistory.flatMap(d => (s.days[d.date].rides ?? [])
    .filter(r => !r.deleting && r.text.length > 1000).map(r => r.text));
  return digestText(sourceJson({ input, comparisonText }));
}
