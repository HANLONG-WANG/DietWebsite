import { MEALS } from "./data";
import {
  batchNutrition,
  batchStatus,
  componentsNutrition,
  movements,
  nutritionOnly,
  r1,
  r2,
  restock,
  shareFor,
  takeQuantity,
  withStar,
} from "./kitchen";
import { recordedMealTime } from "./meal-time";
import { makeDay } from "./model";
import type { Batch, Component, Entry, Food, Meal, State, Take } from "./types";
import type { Op } from "./client/journal-queue";

/**
 * One food being tried out for a meal, with everything that choosing it would write. Kept in this browser only;
 * nothing here reaches the journal, the pantry or the library until the meal's trial is booked.
 */
export type TrialItem = {
  date: string;
  entry: Entry;
  /** The pot cooked for this item when only part of it is eaten. Other trials of the day can take from it. */
  batch?: Batch;
  /** Library foods and recipes saved while choosing it. */
  foods?: { before: Food | null; after: Food }[];
  /** Library foods starred or unstarred while choosing it. */
  stars?: Record<string, boolean>;
};

const EPS = 1e-6;
/** Trial takes come after everything that really happened to a batch, whenever they were typed in. */
const LATER = "9999-12-31T23:59:59.999Z";

const lineTakes = (lines: Component[] = []) => lines.flatMap((c) => (c.take ? [c.take] : []));
const takesOf = ({ entry, batch }: TrialItem): Take[] => [
  ...(entry.take ? [entry.take] : []),
  ...lineTakes(entry.components),
  ...lineTakes(batch?.components),
];

/** The state as it would be with these trials of `date` booked, for display and for choosing the next food. */
export function withTrials(state: State, date: string, items: TrialItem[]): State {
  if (!items.length) return state;
  const foods = new Map(state.foods.map((f) => [f.id, f]));
  for (const item of items) {
    for (const { after } of item.foods ?? []) foods.set(after.id, after);
    for (const [id, on] of Object.entries(item.stars ?? {})) {
      const food = foods.get(id);
      if (food) foods.set(id, withStar(food, on));
    }
  }
  const day = state.days[date] ?? makeDay(state, date);
  return {
    ...state,
    foods: [...foods.values()],
    batches: [...(state.batches ?? []), ...items.flatMap((i) => (i.batch ? [i.batch] : []))],
    days: { ...state.days, [date]: { ...day, entries: [...day.entries, ...items.map((i) => i.entry)] } },
  };
}

/**
 * Re-derives the pantry takes of a day's trials from the stock as it is now: each keeps what the user entered
 * (grams, portions, "all"), and its share and nutrition follow a pot calibrated or corrected in the meantime.
 */
export function resolveTrials(state: State, date: string, items: TrialItem[]): TrialItem[] {
  const done: TrialItem[] = [];
  for (const item of items) {
    // A pot this item cooks is in stock before the item takes from it.
    const stock = (id: string, extra: TrialItem[] = []) => {
      const s = withTrials(state, date, [...done, ...extra]);
      const batch = s.batches?.find((b) => b.id === id);
      return batch && { batch, status: batchStatus(batch, movements(s).get(id)) };
    };
    const settle = (take: Take, extra?: TrialItem[]) => {
      const found = stock(take.batch, extra);
      const share = found && shareFor(found.batch, found.status, take.mode, take.value);
      // Nothing left, or the batch is gone: keep the last known amounts, which `trialIssues` reports.
      return found && share && share > EPS ? { ...found, take: { ...take, share, at: LATER } } : null;
    };
    const lines = (components: Component[]) =>
      components.map((c) => {
        if (!c.take) return c;
        const now = settle(c.take);
        return now ? restock(c, now.batch, now.take) : { ...c, take: { ...c.take, at: LATER } };
      });
    let { entry, batch } = item;
    if (batch && lineTakes(batch.components).length) {
      const components = lines(batch.components);
      batch = { ...batch, incomplete: undefined, ...(componentsNutrition(components) ?? {}), components };
    }
    if (entry.take) {
      const now = settle(entry.take, batch ? [{ ...item, batch, entry: { ...entry, take: undefined } }] : []);
      entry = now
        ? { ...entry, incomplete: undefined, ...batchNutrition(now.batch, now.take.share), ...takeQuantity(now.batch, now.take, now.status), take: now.take }
        : { ...entry, take: { ...entry.take, at: LATER } };
    } else if (entry.components && lineTakes(entry.components).length) {
      const components = lines(entry.components);
      const total = componentsNutrition(components);
      // Totals from a label or a lookup do not follow the lines.
      const follows = !entry.recognition || entry.recognition.method === "estimate";
      entry = { ...entry, ...(total && follows ? { incomplete: undefined, ...nutritionOnly(total) } : {}), components };
    }
    done.push({ ...item, entry, ...(batch ? { batch } : {}) });
  }
  return done;
}

export type TrialIssues = {
  /** Why an item cannot be booked, by entry id. */
  short: Record<string, string>;
  /** Meals whose trial cooks a pot this meal takes from, so they have to be booked first. */
  waits: Meal[];
};

/** What keeps one meal's trial from being booked, judged by real stock; other meals' trial takes do not count. */
export function trialIssues(state: State, date: string, items: TrialItem[], meal: Meal): TrialIssues {
  const mine = items.filter((i) => i.entry.meal === meal);
  const others = items.filter((i) => i.entry.meal !== meal);
  const pots = others.flatMap((i) => (i.batch ? [{ ...i.batch, components: [] }] : []));
  const s = withTrials({ ...state, batches: [...(state.batches ?? []), ...pots] }, date, mine);
  const moves = movements(s);
  const short: TrialIssues["short"] = {};
  for (const item of mine)
    for (const { batch: id } of takesOf(item)) {
      const batch = s.batches!.find((b) => b.id === id);
      if (!batch) {
        short[item.entry.id] = "取用的储备已不存在，请改选或删除";
        continue;
      }
      const status = batchStatus(batch, moves.get(id));
      if (status.remaining > -EPS) continue;
      const wanted = mine.flatMap(takesOf).reduce((sum, t) => sum + (t.batch === id ? t.share : 0), 0);
      const amount = (share: number) =>
        batch.portions
          ? `${r2(share * batch.portions)} 份`
          : status.gramsPerShare
            ? `${Math.round(share * status.gramsPerShare)} 克`
            : `${r1(share * 100)}%`;
      short[item.entry.id] = `「${batch.name}」剩 ${amount(Math.max(0, status.remaining + wanted))}，本餐试算取用 ${amount(wanted)}`;
    }
  const taken = new Set(mine.flatMap(takesOf).map((t) => t.batch));
  const waits = (Object.keys(MEALS) as Meal[]).filter((m) =>
    others.some((i) => i.entry.meal === m && i.batch && taken.has(i.batch.id)),
  );
  return { short, waits };
}

/** The given items plus every trial that takes from a pot they cook, directly or through another pot. */
export function withDependents(items: TrialItem[], ids: string[]): TrialItem[] {
  const out = new Set(items.filter((i) => ids.includes(i.entry.id)));
  for (let size = 0; size !== out.size; ) {
    size = out.size;
    const pots = new Set([...out].flatMap((i) => (i.batch ? [i.batch.id] : [])));
    for (const i of items) if (takesOf(i).some((t) => pots.has(t.batch))) out.add(i);
  }
  return items.filter((i) => out.has(i));
}

/**
 * The writes that book one meal's (resolved) trial, in order. Eating, cooking and taking from the pantry all
 * happen `now`. Entries that take from the pantry go one by one, so that the server refusing one of them for
 * lack of stock leaves the others recorded.
 */
export function bookingOps(state: State, date: string, items: TrialItem[], now = new Date()): Op[] {
  const ops: Op[] = [];
  const foods = new Map(state.foods.map((f) => [f.id, f]));
  const putFood = (before: Food | null, after: Food) => {
    ops.push({ kind: "settings", op: { type: "food.put", before, after } });
    foods.set(after.id, after);
  };
  for (const item of items) {
    for (const { before, after } of item.foods ?? []) putFood(before, after);
    for (const [id, on] of Object.entries(item.stars ?? {})) {
      const food = foods.get(id);
      if (food && !!food.starred !== on) putFood(food, withStar(food, on));
    }
  }
  // The server recognizes a take by its whole value, so equal portions of one batch need different times.
  let tick = 0;
  const stamp = <T extends { take?: Take }>(x: T): T =>
    x.take ? { ...x, take: { ...x.take, at: new Date(now.getTime() + ++tick).toISOString() } } : x;
  for (const { batch } of items)
    if (batch)
      ops.push({
        kind: "batch",
        op: { type: "put", before: null, after: { ...batch, createdAt: now.toISOString(), components: batch.components.map(stamp) } },
      });
  const plain: Entry[] = [];
  const taking: Entry[] = [];
  for (const item of items) {
    const entry: Entry = {
      ...stamp(item.entry),
      ...(item.entry.components ? { components: item.entry.components.map(stamp) } : {}),
      mealTime: recordedMealTime(now),
    };
    (entry.take || lineTakes(entry.components).length ? taking : plain).push(entry);
  }
  if (plain.length) ops.push({ kind: "day", date, op: { add: plain } });
  for (const entry of taking) ops.push({ kind: "day", date, op: { add: [entry] } });
  return ops;
}
