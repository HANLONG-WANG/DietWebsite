import type { Day, State, Weight } from "../types";
import { refreshRideEstimates } from "../ride-energy";
import { makeDay, currentWeight, calibration, today } from "../model";
import {
  applyDay,
  applySettings,
  equal,
  type DayOp,
  type SettingsOp,
} from "../journal-ops";

export type Op =
  | { kind: "day"; date: string; op: DayOp }
  | { kind: "settings"; op: SettingsOp }
  | {
      kind: "weight";
      date: string;
      before: Weight | null;
      after: Weight | null;
    };
export type Pending = Op & { opId: string; sent?: boolean };
export function setWeight(s: State, date: string, weight: Weight | null) {
  const index = s.weights.findIndex((w) => w.date === date);
  s.weights = [...s.weights];
  if (weight) s.weights[index < 0 ? s.weights.length : index] = weight;
  else if (index >= 0) s.weights.splice(index, 1);
  const day = s.days[date];
  if (day && !day.complete) {
    const snapshot = date === today() ? { ...day.snapshot, weight: currentWeight(s,date),
      correction: calibration(s,date).value } : day.snapshot;
    s.days[date] = { ...day, rides: day.rides?.map(r => ({ ...r })), snapshot };
    refreshRideEstimates(s.days[date], weight?.kg);
  }
}
export function replay(state: State, queue: Op[]) {
  const s = {
    ...state,
    days: { ...state.days },
    foods: [...state.foods],
    meals: [...state.meals],
    profile: { ...state.profile, schedule: [...state.profile.schedule] },
  };
  for (const item of queue) {
    if (item.kind === "day") {
      const day = s.days[item.date] ?? makeDay(s, item.date);
      if (day.complete && !("complete" in item.op)) continue;
      const result = applyDay(day, item.op);
      s.days[item.date] = result.day;
      const favorite = "addFavorite" in item.op && item.op.addFavorite;
      if (
        favorite &&
        !result.conflicts.length &&
        !s.foods.some((f) => f.id === favorite.id)
      )
        s.foods.push(favorite);
    } else if (item.kind === "weight") setWeight(s, item.date, item.after);
    else applySettings(s, item.op);
  }
  return s;
}
export function append(queue: Pending[], item: Pending) {
  const last = queue.at(-1);
  if (
    last?.kind === "day" &&
    !last.sent &&
    !item.sent &&
    item.kind === "day" &&
    last.date === item.date &&
    "fields" in item.op &&
    "fields" in last.op
  ) {
    const fields = { ...last.op.fields };
    for (const [k, p] of Object.entries(item.op.fields)) {
      const first = Reflect.get(fields, k);
      Reflect.set(fields, k, {
        before: first ? first.before : p.before,
        after: p.after,
      });
    }
    queue[queue.length - 1] = { ...item, op: { fields } };
  } else queue.push(item);
  return queue;
}
export function dayChanges(before: Day, after: Day): DayOp[] {
  const fields: Extract<DayOp, { fields: unknown }>["fields"] = {};
  for (const key of [
    "note",
    "mode",
    "branch",
    "sleep",
    "feeling",
    "cycling",
    "workHours",
    "extra",
  ] as const) {
    const a =
      key in before.activity
        ? Reflect.get(before.activity, key)
        : Reflect.get(before, key);
    const b =
      key in after.activity
        ? Reflect.get(after.activity, key)
        : Reflect.get(after, key);
    if (!equal(a, b) || (before.mode !== after.mode && key in before.activity))
      Reflect.set(fields, key, { before: a, after: b });
  }
  const ops: DayOp[] = Object.keys(fields).length ? [{ fields }] : [];
  const update = after.entries.flatMap(entry => {
    const original = before.entries.find(e => e.id === entry.id);
    return original && !equal(original, entry) ? [{ before: original, after: entry }] : [];
  });
  if (update.length) ops.push({ update });
  return ops;
}
