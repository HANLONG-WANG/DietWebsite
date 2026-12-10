import type { State } from "./types";
import { cyclingEnergy, digestText, expenditure, rideTotals, sourceJson, totals, trend, usableDay } from "./model";

import { dayPlan, plannedDeficit } from "./energy-plan";
import { nutrition, reportDay, ridingDay, ridingHistory, rideIndex, structuredComparisons } from "./report-analysis";

export function dailyInputs(s: State, day: string) {
  const record = s.days[day] ? reportDay(s.days[day]) : null;
  const intake = record?.entries.length ? totals(record.entries) : null;
  const deficit = record && usableDay(s, record) && intake ? expenditure(record) - intake.kcal : null;
  const plan = record ? dayPlan(s,record,expenditure(record)) : null;
  return { day, plannedDeficit: plan?.deficit ?? plannedDeficit(s,day), plannedIntake: plan?.intake ?? null, planSource: plan?.source ?? "unset", record, weight: s.weights.find(w => w.date === day) ?? null,
    target: s.profile.target, intake,
    cycling: rideTotals(record?.rides ?? []), cyclingEnergy: record ? cyclingEnergy(record) : null,
    expenditure: record ? expenditure(record) : null,
    nutrition: nutrition(record?.entries ?? []),
    ridingDay: record ? ridingDay(s,record) : null,
    structuredComparisons: record ? structuredComparisons(s,record) : undefined,
    rideIndex: record && record.rides?.some(r => !r.deleting) ? rideIndex(s,day) : undefined,
    ridingHistory: record?.rides?.some(r => !r.deleting) ? ridingHistory(s, day) : [],
    weightTrend: trend(s, day).slice(-7),
    deficit, fatEquivalentKg: deficit === null ? null : deficit / 7700 };
}
export function dailyHash(s: State, day: string) {
  const { plannedDeficit: goal, plannedIntake, planSource, ...legacy } = dailyInputs(s,day);
  // v26 included an empty aggregate in fingerprints even on days without rides.
  // Preserve those fingerprints so unrelated reports stay current.
  const emptyTotals = { ...legacy.cycling, effectiveKcal: { count: 0, total: null } };
  const sources = legacy.record?.rides?.length ? legacy : {
    ...legacy,
    cycling: emptyTotals,
    ridingDay: legacy.ridingDay && { ...legacy.ridingDay, totals: emptyTotals },
  };
  const input = goal !== null && planSource !== "historical" ? { ...sources, plannedDeficit: goal, plannedIntake } : sources;
  const comparisonText = input.ridingHistory.flatMap(d => (s.days[d.date].rides ?? [])
    .filter(r => !r.deleting && r.text.length > 1000).map(r => r.text));
  return digestText(sourceJson({ input, comparisonText }));
}
