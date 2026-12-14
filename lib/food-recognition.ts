import { env } from "cloudflare:workers";
import type { z } from "zod";
import type { libraryResult, photoResult } from "./validation";
import { HttpError, mutateDay, mutateSettings, readDay, writeAuxiliary } from "./storage";
import { LineError, recognizedLines } from "./recognition-lines";
import type { foodPhotos } from "../db/schema";
import { localClock } from "./meal-time";
import { coverKey } from "./uploaded-images";
import type { Entry, Food, Meal, MealTime } from "./types";

export type Job = {
  id: string;
  owner_id: string;
  day: string;
  meal: Meal;
  note: string | null;
  grouping: typeof foodPhotos.$inferSelect.grouping;
  deleting: number;
  images: string;
  created_at: string;
  meal_time: string | null;
  time_source: MealTime["source"] | null;
  meal_group: string | null;
  completed_at: string | null;
  purpose: "journal" | "library";
  supplements: string | null;
  reprocess: number;
};
export type Supplement = { at: string; note: string | null; imageStart: number; imageCount: number };
export function describe(job: Job) {
  const keys: string[] = JSON.parse(job.images);
  return {
    id: job.id,
    day: job.day,
    meal: job.meal,
    mealTime: { time: job.meal_time ?? localClock(new Date(job.created_at)), source: job.time_source ?? "upload" },
    status: job.deleting ? "deleting" : job.completed_at ? "done" : "pending",
    grouping: job.grouping,
    purpose: job.purpose,
    note: job.note,
    // Evidence the user added after the first recognition, with the photo indexes it covers.
    supplements: JSON.parse(job.supplements ?? "[]") as Supplement[],
    reprocess: !!job.reprocess,
    images: job.deleting
      ? []
      : keys.map((_, i) => `/api/food-photos?id=${job.id}&image=${i}`),
  };
}
export async function findJob(id: string, owner: string | null) {
  const job = await env
    .DB!.prepare("SELECT * FROM food_photos WHERE id=?")
    .bind(id)
    .first<Job>();
  if (!job || job.deleting || (owner && job.owner_id !== owner))
    throw new HttpError(404, "找不到这组照片");
  return job;
}
export async function pendingFood(owner: string | null, after = "") {
  const { results } = await env
    .DB!.prepare(
      "SELECT * FROM food_photos WHERE completed_at IS NULL AND deleting=0 AND (? IS NULL OR owner_id=?) AND id>? ORDER BY id LIMIT 20",
    )
    .bind(owner, owner, after)
    .all<Job>();
  return {
    jobs: results.map(describe),
    next: results.length === 20 ? results.at(-1)!.id : null,
  };
}

/** A job plus, when it is being re-recognized, the entries it already produced. */
export async function describeWithEntries(job: Job) {
  const info = describe(job);
  if (job.purpose !== "journal" || !job.reprocess) return info;
  const { day } = await readDay(job.owner_id, job.day);
  const existing = (day?.entries ?? []).filter((e) => e.id.startsWith(`photo-${job.id}-`));
  return { ...info, existing };
}

export async function libraryFoods(owner: string) {
  const row = await env
    .DB!.prepare("SELECT payload FROM journal WHERE id='personal' AND owner_id=?")
    .bind(owner)
    .first<{ payload: string }>();
  return row ? ((JSON.parse(row.payload).foods ?? []) as Food[]) : [];
}

const LABELS = { label: "标签识别", lookup: "资料查算", estimate: "照片估算" };

export async function completeFood(
  owner: string | null,
  result: z.infer<typeof photoResult>,
) {
  const job = await findJob(result.id, owner);
  if (job.purpose === "library")
    throw new HttpError(400, "这是食品库建档任务，请用 complete_library_recognition");
  if (job.completed_at) return describe(job);
  if (job.grouping === "food" && result.items.length !== 1)
    throw new HttpError(400, "每个食品项应提交一个识别结果");
  const foods = await libraryFoods(job.owner_id);
  try {
    await mutateDay(job.owner_id, job.day, (day) => {
      const mine = day.entries.filter((e) => e.id.startsWith(`photo-${job.id}-`));
      if (!job.reprocess && mine.length)
        throw new HttpError(409, "该食品已有记录，请重新读取识别任务");
      if (job.reprocess) {
        const covered = new Set(result.items.map((i) => i.replaces).filter(Boolean));
        const missing = mine.filter((e) => !covered.has(e.id));
        if (missing.length)
          throw new HttpError(400, `重新识别需要用 replaces 覆盖原有各项：${missing.map((e) => e.id).join("、")}`);
      }
      const mealGroup = job.meal_group ?? job.id;
      const mealTime = describe(job).mealTime;
      let next = Math.max(-1, ...mine.map((e) => Number(e.id.split("-").at(-1)))) + 1;
      for (const item of result.items) {
        const old = item.replaces ? mine.find((e) => e.id === item.replaces) : undefined;
        if (item.replaces && !old) throw new HttpError(400, `replaces 指向的记录不存在：${item.replaces}`);
        const id = old?.id ?? `photo-${job.id}-${next++}`;
        const { method, basis, note: itemNote, components: lines, evidence, replaces: _r, ...food } = item;
        void _r;
        let components;
        try {
          components = recognizedLines(lines ?? [], foods, id, old?.components);
        } catch (e) {
          throw e instanceof LineError ? new HttpError(400, e.message) : e;
        }
        const note = old ? old.note : result.items.length === 1 ? job.note : itemNote;
        const userEdited = old?.recognition?.userEdited;
        const own = userEdited
          ? {
              name: old!.name, quantity: old!.quantity, unit: old!.unit, kcal: old!.kcal,
              protein: old!.protein, fat: old!.fat, carbs: old!.carbs,
              ...(old!.extra ? { extra: old!.extra } : {}),
            }
          : food;
        const entry: Entry = {
          ...own,
          ...(food.origin && !userEdited ? { origin: food.origin } : old?.origin ? { origin: old.origin } : {}),
          ...(note ? { note } : {}),
          basis: basis && basis !== note ? `${LABELS[method]} · ${basis}`.slice(0, 200) : LABELS[method],
          source: food.source,
          meal: old?.meal ?? job.meal,
          mealGroup: old?.mealGroup ?? mealGroup,
          mealTime: old?.mealTime ?? mealTime,
          ...(components.length ? { components } : {}),
          recognition: {
            method,
            ...(evidence ? { evidence } : {}),
            ...(userEdited ? { userEdited } : {}),
          },
          id,
        };
        const at = day.entries.findIndex((e) => e.id === id);
        if (at >= 0) day.entries[at] = entry;
        else day.entries.push(entry);
      }
      if (day.entries.length > 200)
        throw new HttpError(409, "当天饮食记录超过容量");
      return {
        condition:
          "EXISTS(SELECT 1 FROM food_photos WHERE id=? AND completed_at IS NULL AND deleting=0)",
        args: [job.id],
        statements: (guard, date) => [
          env
            .DB!.prepare(
              `UPDATE food_photos SET completed_at=?, reprocess=0 WHERE id=? AND ${guard}`,
            )
            .bind(new Date().toISOString(), job.id, date),
        ],
      };
    });
  } catch (e) {
    const latest = await findJob(job.id, owner);
    if (latest.completed_at) return describe(latest);
    throw e;
  }
  return describe(await findJob(job.id, owner));
}

/** Creates the library entry for a photo job. Records no intake and touches no day. */
export async function completeLibrary(
  owner: string | null,
  result: z.infer<typeof libraryResult>,
) {
  const job = await findJob(result.id, owner);
  if (job.purpose !== "library")
    throw new HttpError(400, "这是饮食记录任务，请用 complete_food_recognition");
  if (job.completed_at) return describe(job);
  const { components: lines, cover: coverIndex, ...f } = result.food;
  const id = `lib-${job.id}`;
  let components;
  try {
    components = recognizedLines(lines ?? [], await libraryFoods(job.owner_id), id);
  } catch (e) {
    throw e instanceof LineError ? new HttpError(400, e.message) : e;
  }
  if (coverIndex !== undefined && coverIndex >= JSON.parse(job.images).length)
    throw new HttpError(400, `cover 超出照片范围：共 ${JSON.parse(job.images).length} 张，从 0 开始`);
  // The uploader stores a thumbnail per photo; jobs from before covers have none.
  const cover = coverIndex === undefined ? undefined : `${job.id}-${coverIndex}`;
  const hasCover = cover && (await env.BUCKET!.head(coverKey(job.owner_id, cover)));
  const food: Food = {
    ...f,
    id,
    basis: f.basis || `每 ${f.quantity} ${f.unit}`,
    sourcePhotos: job.id,
    ...(components.length ? { components } : {}),
    ...(hasCover ? { cover } : {}),
    ...(job.note ? { note: job.note } : {}),
  };
  await mutateSettings(job.owner_id, (s) => {
    if (!s.foods.some((x) => x.id === food.id)) s.foods.push(food);
  });
  await writeAuxiliary(
    env
      .DB!.prepare("UPDATE food_photos SET completed_at=? WHERE id=? AND completed_at IS NULL")
      .bind(new Date().toISOString(), job.id),
  );
  return describe(await findJob(job.id, owner));
}

/** Library photo jobs still waiting for recognition, newest first. */
export async function pendingLibrary(owner: string) {
  const { results } = await env
    .DB!.prepare(
      "SELECT * FROM food_photos WHERE owner_id=? AND purpose='library' AND completed_at IS NULL AND deleting=0 ORDER BY created_at DESC",
    )
    .bind(owner)
    .all<Job>();
  return results.map(describe);
}
