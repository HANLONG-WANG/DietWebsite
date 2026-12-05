import { env } from "cloudflare:workers";
import type { z } from "zod";
import type { photoResult } from "./validation";
import { HttpError, load, writeJournal } from "./storage";
import { makeDay } from "./model";
import type { Meal } from "./types";

export type Job = {
  id: string; owner_id: string; day: string; meal: Meal;
  note: string | null; deleting: number; images: string; created_at: string; completed_at: string | null;
};
export function describe(job: Job) {
  const keys: string[] = JSON.parse(job.images);
  return {
    id: job.id, day: job.day, meal: job.meal, status: job.deleting ? "deleting" : job.completed_at ? "done" : "pending",
    grouping: job.note === null ? "legacy" : "food", note: job.note,
    images: job.deleting ? [] : keys.map((_, i) => `/api/food-photos?id=${job.id}&image=${i}`),
  };
}
export async function findJob(id: string, owner: string | null) {
  const job = await env.DB!.prepare("SELECT * FROM food_photos WHERE id=?")
    .bind(id).first<Job>();
  if (!job || job.deleting || (owner && job.owner_id !== owner)) throw new HttpError(404, "找不到这组照片");
  return job;
}
export async function pendingFood(owner: string | null, after = "") {
  const { results } = await env.DB!.prepare("SELECT * FROM food_photos WHERE completed_at IS NULL AND deleting=0 AND (? IS NULL OR owner_id=?) AND id>? ORDER BY id LIMIT 20").bind(owner, owner, after).all<Job>();
  return { jobs: results.map(describe), next: results.length === 20 ? results.at(-1)!.id : null };
}

export async function completeFood(owner: string | null, result: z.infer<typeof photoResult>) {
  const job = await findJob(result.id, owner);
  if (job.completed_at) return describe(job);
  if (job.note !== null && result.items.length !== 1) throw new HttpError(400, "每个食品项应提交一个识别结果");
  const { state, revision } = await load(job.owner_id);
  const day = state.days[job.day] ?? makeDay(state, job.day);
  const labels = { label: "标签识别", lookup: "资料查算", estimate: "照片估算" };
  for (const [i, { method, note = job.note, ...food }] of result.items.entries()) {
    day.entries.push({
      ...food, ...(note ? { note } : {}), basis: `${labels[method]} · ${food.basis}`.slice(0, 200),
      meal: job.meal, id: `photo-${job.id}-${i}`,
    });
  }
  if (day.entries.length > 200) throw new HttpError(409, "当天饮食记录超过容量");
  const now = new Date().toISOString();
  day.updatedAt = now;
  state.days[job.day] = day;
  // The queue transition and revision-checked journal write share one D1 transaction.
  const db = env.DB!;
  const [claimed] = await writeJournal(state, payload => [
    db.prepare(`UPDATE food_photos SET completed_at=?, note=CASE WHEN note IS NULL THEN NULL ELSE ? END
      WHERE id=? AND completed_at IS NULL AND deleting=0
      AND COALESCE((SELECT revision FROM journal WHERE id='personal'),0)=?`).bind(now, result.items[0].note ?? job.note, job.id, revision),
    db.prepare(`INSERT INTO journal(id,owner_id,payload,revision,updated_at)
      SELECT 'personal',?,?,?,? WHERE changes()=1
      ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated_at=excluded.updated_at`)
      .bind(job.owner_id, payload, revision + 1, now),
  ]);
  const current = await findJob(job.id, owner);
  if (!claimed.meta.changes && !current.completed_at) throw new HttpError(409, "记录正在更新，请重试本组结果");
  return describe(current);
}
