import type { State } from "./types";
import { cyclingEnergy, digestText, expenditure, rideTotals, sourceJson, totals } from "./model";

export function dailyInputs(s: State, day: string) {
  const record = s.days[day] ?? null;
  const intake = record?.entries.length ? totals(record.entries) : null;
  return { day, record, weight: s.weights.find(w => w.date === day) ?? null,
    target: s.profile.target, intake,
    cycling: rideTotals(record?.rides ?? []), cyclingEnergy: record ? cyclingEnergy(record) : null,
    expenditure: record ? expenditure(record) : null,
    deficit: record?.complete && intake ? expenditure(record) - intake.kcal : null };
}
export function dailyHash(s: State, day: string) {
  return digestText(sourceJson(dailyInputs(s, day)));
}
