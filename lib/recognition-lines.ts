import type { z } from "zod";
import type { agentComponent } from "./validation";
import type { Component, Food } from "./types";
import { componentFactor, convert } from "./kitchen";

export class LineError extends Error {}

const close = (a: number | null, b: number | null) =>
  a === null || b === null ? a === b : Math.abs(a - b) <= Math.max(0.5, Math.abs(b) * 0.01);

/** True when a line's per-unit nutrition matches the library entry it names, after unit conversion. */
export function sameAsLibrary(base: Component["base"], food: Food) {
  const amount = convert(base.quantity, base.unit, food.unit, food.units);
  if (amount === null) return false;
  const f = amount / food.quantity;
  return (["kcal", "protein", "fat", "carbs"] as const).every((k) =>
    close(base[k], food[k] === null ? null : food[k]! * f),
  );
}

/**
 * Turns the agent's lines into journal lines: library links are checked and any line not
 * exactly from the library is marked 临时. On re-recognition, lines the user corrected stay
 * in place of the agent's line with the same name.
 */
export function recognizedLines(
  lines: z.infer<typeof agentComponent>[],
  foods: Food[],
  prefix: string,
  previous: Component[] = [],
): Component[] {
  const fresh = lines.map((c, j): Component => {
    const food = c.foodId ? foods.find((f) => f.id === c.foodId) : undefined;
    const base = { ...c.base };
    const matches = !!food && sameAsLibrary(base, food);
    const line: Component = {
      id: `${prefix}-c${j}`,
      name: c.name,
      ...(food ? { foodId: food.id } : {}),
      ...(!matches ? { temp: true } : {}),
      quantity: c.quantity,
      unit: c.unit,
      base,
      ...(food?.units?.length ? { units: food.units } : {}),
      amountSource: c.amountSource,
      nutritionSource: matches ? "library" : c.nutritionSource === "library" ? "ai" : c.nutritionSource,
      ...(c.inferred ? { inferred: true } : {}),
      ...(c.rawMaterials ? { rawMaterials: c.rawMaterials } : {}),
      ...(c.note ? { note: c.note } : {}),
    };
    if (componentFactor(line) === null)
      throw new LineError(`「${c.name}」的用量单位 ${c.unit} 无法换算到营养基准单位 ${base.unit}`);
    return line;
  });
  const kept = previous.filter((c) => c.edited);
  return [
    ...fresh.map((c) => kept.find((k) => k.name === c.name) ?? c),
    ...kept.filter((k) => !fresh.some((c) => c.name === k.name)),
  ];
}
