import { env } from "cloudflare:workers";
import { z } from "zod";
import { HttpError,writeAuxiliary } from "./storage";
import { deleteImages } from "./uploaded-images";

export type Batch = { set: string; count: number };
type Kind = "food-photos" | "rides";
export function imageKeys(kind: Kind, batches: Batch[]) {
  return batches.flatMap(b => Array.from({ length: b.count }, (_, i) => `${kind}/${b.set}/${i}.jpg`));
}

export async function uploadedBatches(form: FormData, owner: string, job: string, kind: Kind): Promise<Batch[]> {
  const ids = form.getAll("batch");
  if (!ids.length) return [];
  if (form.has("photos") || !z.array(z.string().uuid()).safeParse(ids).success || new Set(ids).size !== ids.length)
    throw new HttpError(400, "照片批次无效");
  const result = await env.DB!.prepare(`SELECT b.id AS 'set', b.count FROM json_each(?) j
    JOIN photo_batches b ON b.id=j.value WHERE b.owner_id=? AND b.job_id=? AND b.kind=?
    AND b.created_at>=? ORDER BY j.key`).bind(JSON.stringify(ids), owner, job, kind, daysAgo(1)).all<Batch>();
  if (result.results.length !== ids.length) throw new HttpError(409, "暂存照片已失效，请重新提交");
  return result.results;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
// Committed batches leave this table in the same transaction as the food or ride.
// Only abandoned batches older than two days are collected, well after finalization expires.
export async function cleanAbandonedBatches() {
  const db = env.DB!;
  const rows = await db.prepare("SELECT id,kind,count FROM photo_batches WHERE created_at<? LIMIT 12")
    .bind(daysAgo(2)).all<{id: string; kind: Kind; count: number}>();
  for (const row of rows.results) {
    await deleteImages(imageKeys(row.kind, [{set: row.id, count: row.count}]));
    await writeAuxiliary(db.prepare("DELETE FROM photo_batches WHERE id=?").bind(row.id));
  }
}
