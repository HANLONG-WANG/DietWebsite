import type {
  Batch,
  Component,
  Entry,
  Food,
  Nutrition,
  State,
  Take,
  UnitConversion,
} from "./types";
import { EXTRA_KEYS, withSalt, type Extra } from "./nutrients";

const EPS = 1e-6;
export const r1 = (n: number) => Math.round(n * 10) / 10;
export const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------- amounts and units ----------

// Metric units are stored in Chinese, the spelling conversions understand; anything else is the food's own unit.
const ALIASES: Record<string, string> = {
  g: "克", G: "克", 公克: "克",
  kg: "千克", KG: "千克", Kg: "千克", 公斤: "千克",
  ml: "毫升", ML: "毫升", mL: "毫升", Ml: "毫升",
  L: "升", l: "升", 公升: "升",
};
/** One spelling per metric unit, so "g" and "克" convert alike and read alike. */
export const normalizeUnit = (unit: string) => ALIASES[unit] ?? unit;

const BUILTIN: UnitConversion[] = [
  { unit: "千克", amount: 1000, of: "克" },
  { unit: "升", amount: 1000, of: "毫升" },
];

/** Converts between units using the food's own conversions. Mass and volume never convert implicitly. */
export function convert(
  quantity: number,
  from: string,
  to: string,
  units: UnitConversion[] = [],
): number | null {
  // Form fields check conversions before saving, so typed spellings are normalized here too.
  from = normalizeUnit(from);
  to = normalizeUnit(to);
  if (from === to) return quantity;
  const table = [...units.map((u) => ({ ...u, unit: normalizeUnit(u.unit), of: normalizeUnit(u.of) })), ...BUILTIN];
  const direct = (a: string, b: string) => {
    if (a === b) return 1;
    const hit = table.find((u) => u.unit === a && u.of === b);
    if (hit) return hit.amount;
    const back = table.find((u) => u.unit === b && u.of === a);
    return back ? 1 / back.amount : null;
  };
  const once = direct(from, to);
  if (once !== null) return quantity * once;
  for (const middle of new Set(table.flatMap((u) => [u.unit, u.of]))) {
    const a = direct(from, middle),
      b = a === null ? null : direct(middle, to);
    if (a !== null && b !== null) return quantity * a * b;
  }
  return null;
}

/** Parses "2", "0.25", "1/3" or "1 / 3". A `ratio` (part of a pot) must not exceed 1. */
export function parseAmount(text: string, ratio = false): number | null {
  const t = text.trim();
  const fraction = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  const v = fraction ? Number(fraction[1]) / Number(fraction[2]) : /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
  return v === null || !Number.isFinite(v) || (ratio && v > 1) ? null : v;
}

// ---------- nutrition math ----------

const PFC = ["protein", "fat", "carbs"] as const;
export const scaleNutrition = (n: Nutrition, f: number): Nutrition => ({
  kcal: n.kcal * f,
  protein: n.protein === null ? null : n.protein * f,
  fat: n.fat === null ? null : n.fat * f,
  carbs: n.carbs === null ? null : n.carbs * f,
  ...(n.extra
    ? {
        extra: Object.fromEntries(
          Object.entries(n.extra).map(([k, v]) => [k, v * f]),
        ) as Extra,
      }
    : {}),
  ...(n.incomplete?.length ? { incomplete: n.incomplete } : {}),
});

/** Sums nutrition. Missing values give a known subtotal flagged in `incomplete`, never a silent zero. */
export function sumNutrition(list: Nutrition[]): Nutrition {
  const incomplete = new Set(list.flatMap((n) => n.incomplete ?? []));
  const out: Nutrition = {
    kcal: list.reduce((s, n) => s + n.kcal, 0),
    protein: null,
    fat: null,
    carbs: null,
  };
  for (const key of PFC) {
    const known = list.filter((n) => n[key] !== null);
    out[key] = known.length ? known.reduce((s, n) => s + n[key]!, 0) : null;
    if (known.length && known.length < list.length) incomplete.add(key);
  }
  const extras = list.map((n) => withSalt(n.extra) ?? {});
  const extra: Extra = {};
  for (const key of EXTRA_KEYS) {
    const known = extras.filter((e) => e[key] !== undefined);
    if (!known.length) continue;
    extra[key] = known.reduce((s, e) => s + e[key]!, 0);
    if (known.length < list.length) incomplete.add(key);
  }
  if (Object.keys(extra).length) out.extra = extra;
  if (incomplete.size) out.incomplete = [...incomplete];
  return out;
}

export const nutritionOnly = (n: Nutrition): Nutrition => ({
  kcal: n.kcal,
  protein: n.protein,
  fat: n.fat,
  carbs: n.carbs,
  ...(n.extra && Object.keys(n.extra).length ? { extra: n.extra } : {}),
  ...(n.incomplete?.length ? { incomplete: n.incomplete } : {}),
});

/** Ratio between the counted amount and the stated nutrition base, or null without a conversion. */
export function componentFactor(c: Component) {
  const amount = convert(c.quantity * (c.used ?? 1), c.unit, c.base.unit, c.units);
  return amount === null ? null : amount / c.base.quantity;
}
export function componentNutrition(c: Component) {
  const f = componentFactor(c);
  return f === null ? null : scaleNutrition(c.base, f);
}
export function componentsNutrition(components: Component[]) {
  const parts = components.map(componentNutrition);
  if (parts.some((p) => p === null)) return null;
  return sumNutrition(parts as Nutrition[]);
}

// ---------- pantry ----------

export type Movement = {
  take: Take;
  /** Who consumed it: an entry, a component of another batch or entry, or a batch event. */
  owner: string;
  kind: "eat" | "cook" | "discard" | "share";
  date?: string;
};

/** Every movement out of every batch, derived from the journal itself. */
export function movements(state: Pick<State, "days" | "batches">) {
  const map = new Map<string, Movement[]>();
  const add = (m: Movement) => {
    const list = map.get(m.take.batch) ?? [];
    list.push(m);
    map.set(m.take.batch, list);
  };
  for (const day of Object.values(state.days))
    for (const e of day.entries) {
      if (e.take) add({ take: e.take, owner: e.id, kind: "eat", date: day.date });
      for (const c of e.components ?? [])
        if (c.take) add({ take: c.take, owner: c.id, kind: "cook", date: day.date });
    }
  for (const b of state.batches ?? []) {
    for (const c of b.components)
      if (c.take) add({ take: c.take, owner: c.id, kind: "cook", date: b.date });
    for (const ev of b.events)
      if (ev.kind !== "calibrate")
        add({ take: ev.take, owner: ev.id, kind: ev.kind });
  }
  for (const list of map.values()) list.sort((a, b) => a.take.at.localeCompare(b.take.at));
  return map;
}

export type BatchStatus = {
  remaining: number;
  /** Grams of the current batch per whole-batch share, after calibrations; null without a weight. */
  gramsPerShare: number | null;
  remainingWeight: number | null;
  used: Movement[];
};

/** Batch state before `at` (default: now), optionally ignoring one consumer being edited. */
export function batchStatus(
  batch: Batch,
  moves: Movement[] = [],
  options: { at?: string; exclude?: string } = {},
): BatchStatus {
  type Step = { at: string; move?: Movement; weight?: number };
  const steps: Step[] = [
    ...moves
      .filter((m) => m.owner !== options.exclude)
      .map((m) => ({ at: m.take.at, move: m })),
    ...batch.events.flatMap((e) =>
      e.kind === "calibrate" ? [{ at: e.at, weight: e.weight }] : [],
    ),
  ]
    .filter((s) => !options.at || s.at < options.at)
    .sort((a, b) => a.at.localeCompare(b.at));
  let remaining = 1,
    gramsPerShare = batch.weight;
  const used: Movement[] = [];
  for (const s of steps) {
    if (s.move) {
      remaining -= s.move.take.share;
      used.push(s.move);
    } else if (s.weight !== undefined && remaining > EPS)
      gramsPerShare = s.weight / remaining;
  }
  if (Math.abs(remaining) < EPS) remaining = 0;
  return {
    remaining,
    gramsPerShare,
    remainingWeight: gramsPerShare === null ? null : gramsPerShare * remaining,
    used,
  };
}

export const TAKE_MODES: Record<Take["mode"], string> = {
  portion: "按份",
  gram: "按克",
  whole: "整锅比例",
  remain: "剩余比例",
  all: "全部吃完",
};

/** Fraction of the original batch for a user input. */
export function shareFor(
  batch: Batch,
  status: BatchStatus,
  mode: Take["mode"],
  value: number,
): number | null {
  if (mode === "all") return status.remaining;
  if (!(value > 0)) return null;
  if (mode === "portion") return batch.portions ? value / batch.portions : null;
  if (mode === "gram")
    return status.gramsPerShare ? value / status.gramsPerShare : null;
  if (mode === "whole") return value;
  return value * status.remaining;
}

export const exceeds = (share: number, status: BatchStatus) =>
  share > status.remaining + EPS;

/** Display quantity for a take: grams when weighed, otherwise portions or percent. */
export function takeQuantity(batch: Batch, take: Take, status: BatchStatus) {
  if (take.mode === "gram") return { quantity: take.value, unit: "克" };
  if (take.mode === "portion") return { quantity: take.value, unit: "份" };
  if (status.gramsPerShare)
    return { quantity: r1(take.share * status.gramsPerShare), unit: "克" };
  if (batch.portions) return { quantity: r2(take.share * batch.portions), unit: "份" };
  return { quantity: r1(take.share * 100), unit: "%" };
}

export function batchNutrition(batch: Batch, share: number) {
  return scaleNutrition(nutritionOnly(batch), share);
}

/** Builds the journal entry for eating `take` from `batch`. */
export function entryFromTake(
  batch: Batch,
  take: Take,
  status: BatchStatus,
  meal: Entry["meal"],
): Omit<Entry, "id"> {
  const n = batchNutrition(batch, take.share);
  const q = takeQuantity(batch, take, status);
  return {
    ...n,
    name: batch.name,
    quantity: q.quantity,
    unit: q.unit,
    basis: `来自储备 · ${batch.date.slice(5).replace("-", "/")} 制作`,
    source: batch.origin === "自制" || !batch.origin ? "自制计算" : batch.origin,
    ...(batch.origin ? { origin: batch.origin } : {}),
    meal,
    take,
  };
}

export const batchList = (state: Pick<State, "days" | "batches">) => {
  const moves = movements(state);
  return (state.batches ?? []).map((batch) => ({
    batch,
    status: batchStatus(batch, moves.get(batch.id)),
  }));
};

/** Ingredient lines of a batch scaled to a share, for display and analysis. */
export function scaledComponents(batch: Batch, share: number) {
  return batch.components.map((c) => ({ ...c, quantity: c.quantity * share }));
}

export const newId = () => crypto.randomUUID();

/** The food with its star set or cleared; an unstarred food carries no `starred` key. */
export function withStar(food: Food, on: boolean): Food {
  const { starred: _starred, ...rest } = food;
  void _starred;
  return on ? { ...rest, starred: true } : rest;
}
/** The food moved to a group; an ungrouped food carries no `group` key. */
export function withGroup(food: Food, group: string | null): Food {
  const { group: _group, ...rest } = food;
  void _group;
  return group ? { ...rest, group } : rest;
}

/** A library food's lines for `ratio` of its basis amount, as a journal entry's own lines. */
export function libraryLines(food: Food, ratio: number): Component[] {
  return (food.components ?? []).map((c) => ({ ...c, id: newId(), quantity: c.quantity * ratio }));
}

// ---------- corrections ----------

export type CorrectionResult = {
  days: Record<string, import("./types").Day>;
  batches: Batch[];
  /** Takes that no longer fit after the correction, e.g. grams beyond a smaller pot. */
  problems: string[];
};

/** Rebuilds a stock line from its batch: same user input, new share and nutrition. */
export function restock(c: Component, batch: Batch, take: Take): Component {
  const n = batchNutrition(batch, take.share);
  return { ...c, take, base: { ...scaleNutrition(n, 1 / c.quantity), quantity: 1, unit: c.unit } };
}

/**
 * Applies a corrected cooking record and re-derives everything that drew from it, in the
 * order it happened: each take keeps what the user entered (grams, portions, share of the
 * whole pot, share of what was left, "all"), and its share and nutrition are recomputed.
 * Downstream batches cooked from this one are corrected the same way. Locked days are
 * included on purpose: the user confirms the whole correction once.
 */
export function correctBatch(
  state: Pick<State, "days" | "batches">,
  corrected: Batch,
): CorrectionResult {
  const days = { ...state.days };
  let batches = (state.batches ?? []).map((b) => (b.id === corrected.id ? corrected : b));
  const changedBatches = new Map<string, Batch>();
  const problems: string[] = [];
  const queue = [corrected.id];
  for (let guard = 0; queue.length && guard < 50; guard++) {
    const id = queue.shift()!;
    let batch = batches.find((b) => b.id === id)!;
    const total = componentsNutrition(batch.components);
    if (total) batch = { ...batch, ...nutritionOnly(total), ...(total.incomplete ? {} : { incomplete: undefined }) };
    batches = batches.map((b) => (b.id === id ? batch : b));
    changedBatches.set(id, batch);
    const moves = movements({ days, batches }).get(id) ?? [];
    const settled: Movement[] = [];
    for (const m of moves) {
      const status = batchStatus(batch, settled, { at: m.take.at });
      const share = shareFor(batch, status, m.take.mode, m.take.value);
      if (share === null || exceeds(share, status)) {
        problems.push(`「${batch.name}」在 ${m.take.at.slice(5, 10)} 的取用超过更正后的余量`);
        settled.push(m);
        continue;
      }
      const take = { ...m.take, share };
      settled.push({ ...m, take });
      if (m.kind === "discard" || m.kind === "share") {
        batch = { ...batch, events: batch.events.map((e) => (e.id === m.owner && e.kind !== "calibrate" ? { ...e, take } : e)) };
        batches = batches.map((b) => (b.id === id ? batch : b));
        changedBatches.set(id, batch);
        continue;
      }
      if (m.date && m.kind === "eat") {
        const day = days[m.date];
        days[m.date] = {
          ...day,
          entries: day.entries.map((e) => {
            if (e.id !== m.owner) return e;
            const n = batchNutrition(batch, share);
            const q = takeQuantity(batch, take, status);
            return { ...e, ...n, ...(n.incomplete ? {} : { incomplete: undefined }), quantity: q.quantity, unit: q.unit, take };
          }),
        };
        continue;
      }
      // A line inside a cooked dish: either an entry eaten at once, or another batch.
      const entryDay = Object.values(days).find((d) => d.entries.some((e) => e.components?.some((c) => c.id === m.owner)));
      if (entryDay) {
        days[entryDay.date] = {
          ...entryDay,
          entries: entryDay.entries.map((e) => {
            if (!e.components?.some((c) => c.id === m.owner)) return e;
            const components = e.components.map((c) => (c.id === m.owner ? restock(c, batch, take) : c));
            const n = componentsNutrition(components);
            return n ? { ...e, ...nutritionOnly(n), ...(n.incomplete ? {} : { incomplete: undefined }), components } : { ...e, components };
          }),
        };
        continue;
      }
      const downstream = batches.find((b) => b.components.some((c) => c.id === m.owner));
      if (downstream) {
        batches = batches.map((b) =>
          b.id === downstream.id
            ? { ...b, components: b.components.map((c) => (c.id === m.owner ? restock(c, batch, take) : c)) }
            : b,
        );
        if (!queue.includes(downstream.id)) queue.push(downstream.id);
      }
    }
  }
  const changedDays: CorrectionResult["days"] = {};
  for (const [date, day] of Object.entries(days)) if (day !== state.days[date]) changedDays[date] = day;
  return { days: changedDays, batches: [...changedBatches.values()], problems };
}

export const AMOUNT_SOURCES: Record<import("./types").AmountSource, string> = {
  weighed: "本人称重",
  entered: "本人填写",
  package: "包装标注",
  official: "官方公开数据",
  ai: "AI 估算",
};
export const NUTRITION_SOURCES: Record<import("./types").NutritionSource, string> = {
  label: "营养成分表",
  library: "食品库",
  official: "官方公开数据",
  database: "食品成分数据库",
  ai: "AI 估算",
};
