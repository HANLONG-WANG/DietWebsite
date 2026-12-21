import { z } from "zod";
import {
  daySchema,
  entry,
  food,
  stateSchema,
  date,
  deficitKcal,
  deficitWeek,
  activityGoals,
  batch,
} from "./validation";
import { historicalIntake } from "./energy-plan";
import { correctBatch, withGroup } from "./kitchen";
import { sourceJson } from "./model";
import type { Day, State } from "./types";

export const equal = (a: unknown, b: unknown) =>
  sourceJson(a) === sourceJson(b);
const pair = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({ before: schema, after: schema });
const fields = daySchema.shape,
  activity = fields.activity.shape;
const fieldSchema = z
  .object({
    mode: pair(fields.mode),
    branch: pair(fields.branch),
    note: pair(fields.note),
    sleep: pair(fields.sleep),
    feeling: pair(fields.feeling),
    cycling: pair(activity.cycling),
    workHours: pair(activity.workHours),
    extra: pair(activity.extra),
  })
  .partial()
  .strict();
export const dayOpSchema = z.union([
  z.object({ fields: fieldSchema }).strict(),
  z
    .object({
      add: z.array(entry).min(1).max(200),
      at: z.number().int().nonnegative().optional(),
      addFavorite: food.optional(),
    })
    .strict(),
  z
    .object({
      update: z.array(pair(entry)).min(1),
      addFavorite: food.optional(),
    })
    .strict(),
  z.object({ remove: z.array(z.string()).min(1) }).strict(),
  z.object({ complete: z.boolean() }).strict(),
]);
export type DayOp = z.infer<typeof dayOpSchema>;
export type Conflict = { name: string; mine: unknown; retry: DayOp };
export class Locked extends Error {}
export function applyDay(current: Day, op: DayOp) {
  const conflicts: Conflict[] = [];
  const day = {
    ...current,
    activity: { ...current.activity },
    entries: [...current.entries],
  };
  if ("complete" in op) day.complete = op.complete;
  else if (day.complete) throw new Locked();
  else if ("fields" in op) {
    for (const [key, { before, after }] of Object.entries(op.fields)) {
      const target = key in activity ? day.activity : day;
      const value = Reflect.get(target, key);
      if (equal(value, before)) Reflect.set(target, key, after);
      else if (!equal(value, after))
        conflicts.push({
          name: key,
          mine: after,
          retry: { fields: { [key]: { before: value, after } } },
        });
    }
  } else if ("add" in op) {
    let at = op.at ?? day.entries.length;
    for (const e of op.add)
      if (!day.entries.some((x) => x.id === e.id))
        day.entries.splice(at++, 0, e);
  } else if ("remove" in op)
    day.entries = day.entries.filter((e) => !op.remove.includes(e.id));
  else
    for (const { before, after } of op.update) {
      const i = day.entries.findIndex((e) => e.id === before.id),
        value = day.entries[i];
      if (before.id !== after.id) throw Error("食品编号不可修改");
      if (equal(value, before)) day.entries[i] = after;
      else if (!equal(value, after))
        conflicts.push({
          name: after.name,
          mine: after,
          retry: value
            ? {
                update: [{ before: value, after }],
                addFavorite: op.addFavorite,
              }
            : { add: [after], addFavorite: op.addFavorite },
        });
    }
  if (
    day.snapshot.model === "weight-adaptive-v1" &&
    (day.mode !== current.mode || day.branch !== current.branch)
  ) {
    day.historicalIntake = historicalIntake(current);
  }
  return { day, conflicts };
}
const profile = stateSchema.shape.profile.shape;
const profileFields = z
  .object({
    height: pair(profile.height),
    age: pair(profile.age),
    sex: pair(profile.sex),
    initialWeight: pair(profile.initialWeight),
    startDate: pair(profile.startDate),
    target: pair(profile.target),
    calibration: pair(profile.calibration),
  })
  .partial()
  .strict();
const meal = stateSchema.shape.meals.element;
export const settingsSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("plan.activity"), date, before: activityGoals.nullable(), after: activityGoals }),
  z.object({
    type: z.literal("plan.week"),
    date,
    ...pair(deficitWeek.nullable()).shape,
  }),
  z.object({
    type: z.literal("plan.date"),
    date,
    ...pair(deficitKcal.nullable()).shape,
  }),
  z.object({ type: z.literal("profile"), fields: profileFields }),
  z.object({
    type: z.literal("schedule"),
    index: z.number().int().min(0).max(6),
    ...pair(fields.mode).shape,
  }),
  z.object({
    type: z.literal("food.put"),
    before: food.nullable(),
    after: food,
  }),
  z.object({
    type: z.literal("meal.put"),
    before: meal.nullable(),
    after: meal,
  }),
  z.object({ type: z.literal("food.delete"), before: food }),
  // Changes a library group as the user changed it: the foods now in group `from` move to `to` (a rename; null
  // ungroups them), `add` joins them, and `remove` leaves it. Only what the user touched is named, so foods another
  // device moved meanwhile stay where they are. `from` is null for a new group.
  z.object({
    type: z.literal("food.group"),
    from: food.shape.group.unwrap().nullable(),
    to: food.shape.group.unwrap().nullable(),
    add: z.array(z.string().min(1)).max(2000),
    remove: z.array(z.string().min(1)).max(2000),
  }),
  z.object({ type: z.literal("meal.delete"), before: meal }),
]);
export type SettingsOp = z.infer<typeof settingsSchema>;
export const batchOpSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("put"), before: batch.nullable(), after: batch }),
  z.object({ type: z.literal("delete"), before: batch }),
  // Corrects a cooking record and everything that drew from it, including locked days.
  z.object({ type: z.literal("correct"), before: batch, after: batch }),
]);
export type BatchOp = z.infer<typeof batchOpSchema>;
/** Client-side replay of a batch write; the server repeats the same CAS. */
export function applyBatch(s: Pick<State, "batches" | "days">, op: BatchOp) {
  const list = s.batches ?? [];
  const id = (op.type === "delete" ? op.before : op.after).id;
  const current = list.find((b) => b.id === id) ?? null;
  if (!equal(current, op.before)) return false;
  if (op.type === "correct") {
    const result = correctBatch(s, op.after);
    if (result.problems.length) return false;
    s.days = { ...s.days, ...result.days };
    s.batches = list.map((b) => result.batches.find((x) => x.id === b.id) ?? b);
    return true;
  }
  s.batches =
    op.type === "delete"
      ? list.filter((b) => b.id !== id)
      : current
        ? list.map((b) => (b.id === id ? op.after : b))
        : [...list, op.after];
  return true;
}
type Settings = Pick<State, "profile" | "foods" | "meals" | "plans">;
export function applySettings(s: Settings, op: SettingsOp) {
  const conflicts: { name: string; retry: SettingsOp }[] = [];
  if (op.type === "plan.activity") {
    const plans = s.plans ?? { weeks: {}, dates: {} };
    const current = plans.activities?.[op.date] ?? null;
    if (equal(current, op.before)) {
      s.plans = { ...plans, activities: { ...plans.activities, [op.date]: op.after } };
    } else if (!equal(current, op.after)) {
      conflicts.push({ name: "活动缺口计划", retry: { ...op, before: current } });
    }
  } else if (op.type === "plan.week" || op.type === "plan.date") {
    const plans = s.plans ?? { weeks: {}, dates: {} };
    const values = op.type === "plan.week" ? plans.weeks : plans.dates;
    const current = values[op.date] ?? null;
    if (equal(current, op.before)) {
      if (op.type === "plan.week") {
        const weeks = { ...plans.weeks };
        if (op.after === null) delete weeks[op.date];
        else weeks[op.date] = op.after;
        s.plans = { ...plans, weeks };
      } else {
        const dates = { ...plans.dates };
        if (op.after === null) delete dates[op.date];
        else dates[op.date] = op.after;
        s.plans = { ...plans, dates };
      }
    } else if (!equal(current, op.after)) {
      conflicts.push({
        name: "计划热量缺口",
        retry: { ...op, before: current } as SettingsOp,
      });
    }
  } else if (op.type === "profile") {
    for (const [key, { before, after }] of Object.entries(op.fields)) {
      const value = Reflect.get(s.profile, key);
      if (equal(value, before)) Reflect.set(s.profile, key, after);
      else if (!equal(value, after))
        conflicts.push({
          name: key,
          retry: {
            type: "profile",
            fields: { [key]: { before: value, after } },
          },
        });
    }
  } else if (op.type === "schedule") {
    const value = s.profile.schedule[op.index];
    if (value === op.before) s.profile.schedule[op.index] = op.after;
    else if (value !== op.after)
      conflicts.push({ name: "每周安排", retry: { ...op, before: value } });
  } else if (op.type === "food.group") {
    const inGroup = (f: { group?: string }) => op.from !== null && f.group === op.from;
    s.foods = s.foods.map((f) =>
      op.remove.includes(f.id) && inGroup(f)
        ? withGroup(f, null)
        : op.add.includes(f.id) || inGroup(f)
          ? withGroup(f, op.to)
          : f,
    );
  } else {
    const list: { id: string; name: string }[] = op.type.startsWith("food.") ? s.foods : s.meals;
    const after = "after" in op ? op.after : null,
      id = (after ?? op.before)!.id;
    const index = list.findIndex((x) => x.id === id),
      value = list[index] ?? null;
    if (equal(value, op.before)) {
      if (after) Reflect.set(list, index < 0 ? list.length : index, after);
      else list.splice(index, 1);
    } else if (!equal(value, after))
      conflicts.push({
        name: (after ?? op.before)!.name,
        retry: { ...op, before: value } as SettingsOp,
      });
  }
  return conflicts;
}
