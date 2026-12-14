import type { Food } from "./types";

/** Compact library view for the recognition agent. Recipes expose their per-portion values only. */
export function libraryForAgent(foods: Food[]) {
  return foods.map((f) => ({
    id: f.id,
    name: f.name,
    ...(f.brand ? { brand: f.brand } : {}),
    kind: f.recipe ? "recipe" : (f.kind ?? "ingredient"),
    per: { quantity: f.quantity, unit: f.unit },
    kcal: f.kcal,
    protein: f.protein,
    fat: f.fat,
    carbs: f.carbs,
    ...(f.extra ? { extra: f.extra } : {}),
    ...(f.units?.length ? { units: f.units } : {}),
    ...(f.rawState ? { rawState: f.rawState } : {}),
    ...(f.cooking ? { cooking: f.cooking } : {}),
    ...(f.rawMaterials ? { rawMaterials: f.rawMaterials } : {}),
    basis: f.basis,
    source: f.source,
  }));
}
