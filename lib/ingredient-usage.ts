import type { AmountSource, Component, Day, Entry, Nutrition, State } from "./types";
import { componentNutrition, r1, scaleNutrition, sumNutrition } from "./kitchen";

/** One ingredient actually eaten, after following pantry batches down to what went into the pot. */
export type UsageLine = {
  date: string;
  meal: Entry["meal"];
  entryId: string;
  entryName: string;
  name: string;
  foodId?: string;
  /** Amount counted for this entry: input × counted ratio × share of the batch eaten. */
  quantity: number;
  unit: string;
  nutrition: Nutrition | null;
  amountSource?: AmountSource;
  nutritionSource?: Component["nutritionSource"];
  temp?: boolean;
  inferred?: boolean;
  edited?: boolean;
  rawMaterials?: string;
  /** Batches passed through, outermost first, e.g. ["蛋炒饭", "白米饭"]. */
  via: string[];
};

type Ctx = Pick<State, "batches">;

function expand(s: Ctx, c: Component, factor: number, via: string[], depth = 0): Omit<UsageLine, "date" | "meal" | "entryId" | "entryName">[] {
  if (c.take && depth < 10) {
    const batch = s.batches?.find((b) => b.id === c.take!.batch);
    // A line drawn from the pantry stands for that batch's own lines, never in addition to them.
    if (batch) return batch.components.flatMap((u) => expand(s, u, factor * c.take!.share, [...via, batch.name], depth + 1));
  }
  const n = componentNutrition(c);
  return [
    {
      name: c.name,
      ...(c.foodId ? { foodId: c.foodId } : {}),
      quantity: c.quantity * (c.used ?? 1) * factor,
      unit: c.unit,
      nutrition: n && scaleNutrition(n, factor),
      ...(c.amountSource ? { amountSource: c.amountSource } : {}),
      ...(c.nutritionSource ? { nutritionSource: c.nutritionSource } : {}),
      ...(c.temp ? { temp: true } : {}),
      ...(c.inferred ? { inferred: true } : {}),
      ...(c.edited ? { edited: true } : {}),
      ...(c.rawMaterials ? { rawMaterials: c.rawMaterials } : {}),
      via,
    },
  ];
}

/** Ingredient lines behind one journal entry; empty when the entry has no breakdown. */
export function entryLines(s: Ctx, date: string, entry: Entry): UsageLine[] {
  const head = { date, meal: entry.meal, entryId: entry.id, entryName: entry.name };
  if (entry.components?.length) return entry.components.flatMap((c) => expand(s, c, 1, [])).map((l) => ({ ...head, ...l }));
  const batch = entry.take && s.batches?.find((b) => b.id === entry.take!.batch);
  if (batch) return batch.components.flatMap((c) => expand(s, c, entry.take!.share, [batch.name])).map((l) => ({ ...head, ...l }));
  return [];
}

export const dayLines = (s: Ctx, day: Day) => day.entries.flatMap((e) => entryLines(s, day.date, e));

/**
 * How much of the recorded intake has an ingredient breakdown, and where the line amounts came from.
 * Energy coverage is not the same as completeness of any one nutrient.
 */
export function coverage(s: Ctx, days: Day[]) {
  const entries = days.flatMap((d) => d.entries.map((e) => ({ d, e })));
  const itemized = entries.filter(({ d, e }) => entryLines(s, d.date, e).length);
  const intakeKcal = entries.reduce((n, { e }) => n + e.kcal, 0);
  const itemizedKcal = itemized.reduce((n, { e }) => n + e.kcal, 0);
  const lines = days.flatMap((d) => dayLines(s, d));
  const lineKcalBySource: Record<string, number> = {};
  for (const l of lines) {
    const key = l.amountSource ?? "unknown";
    lineKcalBySource[key] = r1((lineKcalBySource[key] ?? 0) + (l.nutrition?.kcal ?? 0));
  }
  return {
    entries: entries.length,
    itemizedEntries: itemized.length,
    intakeKcal: r1(intakeKcal),
    itemizedKcal: r1(itemizedKcal),
    /** Share of recorded kcal whose entries have lines (0–1); null without intake. */
    itemizedShare: intakeKcal ? itemizedKcal / intakeKcal : null,
    /** Kcal of the lines themselves by how their amounts were obtained. */
    lineKcalBySource,
    inferredLineKcal: r1(lines.filter((l) => l.inferred).reduce((n, l) => n + (l.nutrition?.kcal ?? 0), 0)),
  };
}

/** Recorded totals vs the sum of an entry's lines; a label can differ from estimated lines. */
export function entryGap(s: Ctx, date: string, entry: Entry) {
  const lines = entryLines(s, date, entry);
  if (!lines.length) return null;
  const sum = lines.every((l) => l.nutrition) ? sumNutrition(lines.map((l) => l.nutrition!)) : null;
  return {
    lineKcal: sum ? r1(sum.kcal) : null,
    gapKcal: sum ? r1(sum.kcal - entry.kcal) : null,
    method: entry.recognition?.method ?? (entry.take ? "pantry" : "cooked"),
  };
}

/** Per-ingredient totals over some days, grouped by name; amounts only add up within the same unit. */
export function byIngredient(s: Ctx, days: Day[]) {
  const map = new Map<string, { name: string; kcal: number; protein: number; amounts: Record<string, number>; entries: Set<string> }>();
  for (const l of days.flatMap((d) => dayLines(s, d))) {
    const row = map.get(l.name) ?? { name: l.name, kcal: 0, protein: 0, amounts: {}, entries: new Set<string>() };
    row.kcal += l.nutrition?.kcal ?? 0;
    row.protein += l.nutrition?.protein ?? 0;
    row.amounts[l.unit] = (row.amounts[l.unit] ?? 0) + l.quantity;
    row.entries.add(l.entryId);
    map.set(l.name, row);
  }
  return [...map.values()]
    .map((r) => ({
      name: r.name,
      kcal: r1(r.kcal),
      protein: r1(r.protein),
      amounts: Object.fromEntries(Object.entries(r.amounts).map(([u, q]) => [u, r1(q)])),
      entries: r.entries.size,
    }))
    .sort((a, b) => b.kcal - a.kcal);
}

