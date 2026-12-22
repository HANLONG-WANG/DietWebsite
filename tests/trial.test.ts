import test from "node:test";
import assert from "node:assert/strict";
import { replay } from "../lib/client/journal-queue";
import { entryFromTake, batchStatus, movements } from "../lib/kitchen";
import { bookingOps, resolveTrials, trialIssues, withDependents, withTrials, type TrialItem } from "../lib/trial";
import { makeDay } from "../lib/model";
import type { Batch, Meal, State } from "../lib/types";

const date = "2026-12-20";
const base: State = {
  profile: {
    height: 175, age: 30, sex: "male", initialWeight: 100, startDate: "2026-12-01", target: 80,
    schedule: Array(7).fill("rest"), calibration: false,
  },
  days: {}, weights: [], foods: [], batches: [], meals: [], reviews: [],
};
const pot: Batch = {
  id: "curry", name: "咖喱", date, createdAt: "", components: [], portions: 4, weight: 800, events: [],
  kcal: 1600, protein: 80, fat: 60, carbs: 160,
};
const portions = (id: string, meal: Meal, value: number, batch?: Batch): TrialItem => ({
  date,
  entry: {
    id,
    ...entryFromTake(pot, { batch: "curry", mode: "portion", value, share: value / 4, at: "" }, batchStatus(pot), meal),
  },
  ...(batch ? { batch } : {}),
});

test("晚餐可以取用午餐试算的一锅，但午餐要先入账；入账后按入账时刻记录并扣减", () => {
  const items = resolveTrials(base, date, [portions("a", "lunch", 1, pot), portions("b", "lunch", 1), portions("c", "dinner", 2)]);
  assert.equal(items[2].entry.kcal, 800);
  assert.deepEqual(trialIssues(base, date, items, "dinner"), { short: {}, waits: ["lunch"] });
  assert.deepEqual(trialIssues(base, date, items, "lunch"), { short: {}, waits: [] });
  assert.deepEqual(withDependents(items, ["a"]).map((i) => i.entry.id), ["a", "b", "c"]);
  assert.equal(base.batches!.length, 0);

  const now = new Date("2026-12-20T04:30:00Z");
  const ops = bookingOps(base, date, items.filter((i) => i.entry.meal === "lunch"), now);
  assert.deepEqual(ops.map((o) => o.kind), ["batch", "day", "day"]);
  const booked = replay(base, ops.map((o, i) => ({ ...o, opId: String(i) })));
  const [a, b] = booked.days[date].entries;
  assert.equal(a.mealTime!.time, "13:30");
  // Equal portions stay distinguishable, or the server would skip the stock check for the second.
  assert.notEqual(a.take!.at, b.take!.at);
  assert.equal(batchStatus(booked.batches![0], movements(booked).get("curry")).remaining, 0.5);
  assert.deepEqual(trialIssues(booked, date, [items[2]], "dinner"), { short: {}, waits: [] });
});

test("试算后储备被吃掉时不能入账；校准后按原来填的克数重算", () => {
  const eaten = portions("real", "breakfast", 3).entry;
  eaten.take!.at = "2026-12-20T00:00:00Z";
  const state: State = { ...base, batches: [pot], days: { [date]: { ...makeDay(base, date), entries: [eaten] } } };
  const over = resolveTrials(state, date, [portions("a", "lunch", 2)]);
  assert.match(trialIssues(state, date, over, "lunch").short.a, /剩 1 份，本餐试算取用 2 份/);

  const grams = portions("g", "lunch", 1);
  grams.entry.take = { batch: "curry", mode: "gram", value: 100, share: 0.125, at: "" };
  assert.equal(resolveTrials(state, date, [grams])[0].entry.kcal, 200);
  const calibrated = { ...pot, events: [{ id: "e", at: "2026-12-20T01:00:00Z", kind: "calibrate" as const, weight: 160 }] };
  assert.equal(resolveTrials({ ...state, batches: [calibrated] }, date, [grams])[0].entry.kcal, 250);
});

test("食品库的改动随试算走，入账时才写入", () => {
  const rice = { id: "rice", name: "米饭", quantity: 100, unit: "克", basis: "", source: "", kcal: 116, protein: 3, fat: 0, carbs: 26 };
  const state: State = { ...base, foods: [rice] };
  const entry = { ...rice, id: "e", meal: "lunch" as const, foodId: "rice" };
  const item: TrialItem = { date, entry, stars: { rice: true }, foods: [{ before: null, after: { ...rice, id: "new", name: "新食品" } }] };
  assert.equal(withTrials(state, date, [item]).foods.length, 2);
  assert.equal(state.foods[0], rice);
  const booked = replay(state, bookingOps(state, date, [item]).map((o, i) => ({ ...o, opId: String(i) })));
  assert.equal(booked.foods.find((f) => f.id === "rice")!.starred, true);
  assert.equal(booked.foods.length, 2);
  assert.equal(booked.days[date].entries.length, 1);
});
