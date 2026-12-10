import { env } from "cloudflare:workers";
import type { z } from "zod";
import type { photoResult } from "./validation";
import { HttpError, mutateDay } from "./storage";
import type { foodPhotos } from "../db/schema";
import { localClock } from "./meal-time";
import type { Meal, MealTime } from "./types";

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
};
export function describe(job: Job) {
  const keys: string[] = JSON.parse(job.images);
  return {
    id: job.id,
    day: job.day,
    meal: job.meal,
    mealTime: { time: job.meal_time ?? localClock(new Date(job.created_at)), source: job.time_source ?? "upload" },
    status: job.deleting ? "deleting" : job.completed_at ? "done" : "pending",
    grouping: job.grouping,
    note: job.note,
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

export async function completeFood(
  owner: string | null,
  result: z.infer<typeof photoResult>,
) {
  const job = await findJob(result.id, owner);
  if (job.completed_at) return describe(job);
  if (job.grouping === "food" && result.items.length !== 1)
    throw new HttpError(400, "每个食品项应提交一个识别结果");
  try {
    await mutateDay(job.owner_id, job.day, (day) => {
      const labels = {
        label: "标签识别",
        lookup: "资料查算",
        estimate: "照片估算",
      };
      if (day.entries.some((e) => e.id.startsWith(`photo-${job.id}-`))) {
        throw new HttpError(409, "该食品已有记录，请重新读取识别任务");
      }
      const mealGroup = job.meal_group ?? job.id;
      const previous = day.entries.find(e => e.meal === job.meal && e.mealGroup === mealGroup);
      const mealTime = previous ? previous.mealTime : describe(job).mealTime;
      for (const [i, { method, basis, note: itemNote, ...food }] of result.items.entries()) {
        const note = result.items.length === 1 ? job.note : itemNote;
        day.entries.push({
          ...food,
          ...(note ? { note } : {}),
          basis: basis && basis !== note
            ? `${labels[method]} · ${basis}`.slice(0, 200)
            : labels[method],
          meal: job.meal, mealGroup, mealTime,
          id: `photo-${job.id}-${i}`,
        });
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
              `UPDATE food_photos SET completed_at=? WHERE id=? AND ${guard}`,
            )
            .bind(
              new Date().toISOString(),
              job.id,
              date,
            ),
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
