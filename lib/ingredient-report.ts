import type { State } from "./types";
import { addDays } from "./dates";
import { r1 } from "./kitchen";
import { byIngredient, coverage, dayLines, entryGap } from "./ingredient-usage";

/** What the daily report agent reads about ingredients: lines, label gaps and coverage. */
export function dayIngredients(s: State, date: string) {
  const day = s.days[date];
  if (!day) return null;
  return {
    coverage: coverage(s, [day]),
    lines: dayLines(s, day).map((l) => ({
      entry: l.entryName,
      meal: l.meal,
      name: l.name,
      quantity: r1(l.quantity),
      unit: l.unit,
      kcal: l.nutrition && r1(l.nutrition.kcal),
      protein: l.nutrition?.protein == null ? null : r1(l.nutrition.protein),
      fat: l.nutrition?.fat == null ? null : r1(l.nutrition.fat),
      ...(l.amountSource ? { amountSource: l.amountSource } : {}),
      ...(l.inferred ? { inferred: true } : {}),
      ...(l.via.length ? { via: l.via } : {}),
    })),
    gaps: day.entries.flatMap((e) => {
      const g = entryGap(s, date, e);
      return g && g.gapKcal !== null && Math.abs(g.gapKcal) >= 1 ? [{ entry: e.name, recorded: r1(e.kcal), ...g }] : [];
    }),
  };
}

/** Week-level ingredient picture for the weekly review: per-ingredient totals, sources and coverage. */
export function weekIngredients(s: State, week: string) {
  const end = addDays(week, 6);
  const days = Object.values(s.days).filter((d) => d.date >= week && d.date <= end);
  const byOrigin: Record<string, number> = {};
  for (const e of days.flatMap((d) => d.entries)) byOrigin[e.origin ?? "未填写"] = r1((byOrigin[e.origin ?? "未填写"] ?? 0) + e.kcal);
  return { week, coverage: coverage(s, days), byIngredient: byIngredient(s, days).slice(0, 40), originKcal: byOrigin };
}
