import { env } from "cloudflare:workers";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import { serviceIdentity } from "../../../lib/service-identity";
import { errorResponse, HttpError, load, save, sameOrigin, writeJournal } from "../../../lib/storage";
import { date, mealSchema, photoResult } from "../../../lib/validation";
import { imageKeys, uploadedBatches } from "../../../lib/photo-batches";
import { deleteImages, jpegBuffers, readImage, storeImages } from "../../../lib/uploaded-images";
import { lockedDayMessage } from "../../../lib/day-lock";
import { completeFood, describe, findJob, pendingFood, type Job } from "../../../lib/food-recognition";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const json = (value: unknown) => Response.json(value, { headers });
export async function GET(request: Request) {
  try {
    const owner = await serviceIdentity();
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    if (id) {
      const job = await findJob(id, owner);
      const index = params.get("image");
      if (index === null) return json(describe(job));
      const key = /^\d+$/.test(index) && JSON.parse(job.images)[Number(index)];
      return await readImage(key || undefined);
    }
    const day = params.get("day");
    if (day !== null && !date.safeParse(day).success) throw new HttpError(400, "日期无效");
    if (!day) return json({ instructions: "/photo-agent.md", ...await pendingFood(owner, params.get("after") ?? "") });
    const { results } = await env.DB!.prepare("SELECT * FROM food_photos WHERE day=? AND (? IS NULL OR owner_id=?) ORDER BY created_at")
      .bind(day, owner, owner).all<Job>();
    return json({ instructions: "/photo-agent.md", jobs: results.map(describe), next: null });
  } catch (e) { return errorResponse(e); }
}

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再上传照片");
    const form = await request.formData();
    const parsed = z.object({ id: z.string().uuid(), day: date, meal: mealSchema, note: z.string().trim().max(1000).optional() }).safeParse(Object.fromEntries(form));
    const files = form.getAll("photos");
    if (!parsed.success || (!files.length && !form.has("batch")))
      throw new HttpError(400, "请选择日期、餐次，并添加至少一张照片");
    const { id, day, meal } = parsed.data;
    const { state } = await load(user.userId);
    const existing = await env.DB!.prepare("SELECT * FROM food_photos WHERE id=?").bind(id).first<Job>();
    if (existing) return json(describe(await findJob(id, user.userId)));
    if (state.days[day]?.complete) throw new HttpError(409, lockedDayMessage(day));
    const batches = await uploadedBatches(form, user.userId, id, "food-photos");
    const keys = batches.length ? imageKeys("food-photos", batches) :
      await storeImages(`food-photos/${crypto.randomUUID()}`, await jpegBuffers(files));
    // Recheck at insertion because the day may have been locked during upload.
    const insert = env.DB!.prepare(`INSERT OR IGNORE INTO food_photos(id,owner_id,day,meal,images,created_at,note)
      SELECT ?,?,?,?,?,?,? WHERE COALESCE((SELECT json_extract(payload, ?) FROM journal WHERE id='personal'),0)=0`)
      .bind(id, user.userId, day, meal, JSON.stringify(keys), new Date().toISOString(), parsed.data.note ?? null,
        `$.days."${day}".complete`);
    const [inserted] = await env.DB!.batch([insert, env.DB!.prepare("DELETE FROM photo_batches WHERE id IN (SELECT value FROM json_each(?)) AND changes()=1").bind(JSON.stringify(batches.map(b => b.set)))]);
    if (!inserted.meta.changes) {
      if (!batches.length) await deleteImages(keys);
      const retry = await env.DB!.prepare("SELECT id FROM food_photos WHERE id=?").bind(id).first();
      if (!retry) throw new HttpError(409, lockedDayMessage(day));
    }
    return json(describe(await findJob(id, user.userId)));
  } catch (e) { return errorResponse(e); }
}

export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = photoResult.safeParse(await request.json());
    if (!body.success) throw new HttpError(400, "请提供有效的照片编号、食物、热量和估算依据");
    return json(await completeFood(owner, body.data));
  } catch (e) { return errorResponse(e); }
}

export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再删除食品");
    const params = new URL(request.url).searchParams;
    const id = params.get("id"), entryId = params.get("entryId");
    if (!z.string().uuid().safeParse(id).success)
      throw new HttpError(400, "照片编号无效");
    if (entryId !== null && entryId.match(/^photo-(.+)-\d+$/)?.[1] !== id)
      throw new HttpError(400, "食品编号无效");

    const db = env.DB!;
    const job = await db.prepare("SELECT * FROM food_photos WHERE id=? AND owner_id=?")
      .bind(id, user.userId).first<Job>();
    if (!job) return new Response(null, { status: 204 });

    const { state, revision } = await load(user.userId);
    const day = state.days[job.day];
    if (day?.complete) throw new HttpError(409, lockedDayMessage(job.day));
    if (!job.deleting) {
      const belongs = (e: { id: string }) => e.id.startsWith(`photo-${job.id}-`);
      const entries = day?.entries.filter(e => entryId ? e.id !== entryId : !belongs(e));
      const changed = day && entries && entries.length !== day.entries.length;
      const now = new Date().toISOString();
      if (changed) {
        day.entries = entries;
        day.updatedAt = now;
      }
      if (entryId && entries?.some(belongs)) {
        if (changed) await save(user.userId, state, revision);
        return new Response(null, { status: 204 });
      }

      // Retain the object keys until R2 confirms removal. A retry can finish cleanup.
      const mark = db.prepare(`UPDATE food_photos SET deleting=1 WHERE id=? AND deleting=0
        AND COALESCE((SELECT revision FROM journal WHERE id='personal'),0)=?`).bind(job.id, revision);
      const [marked] = changed ? await writeJournal(state, payload => [mark,
        db.prepare("UPDATE journal SET payload=?, revision=revision+1, updated_at=? WHERE id='personal' AND changes()=1")
          .bind(payload, now),
      ]) : await db.batch([mark]);
      if (!marked.meta.changes) throw new HttpError(409, "食品记录刚刚更新，请重试删除");
    }

    await deleteImages(JSON.parse(job.images));
    await db.prepare("DELETE FROM food_photos WHERE id=? AND deleting=1").bind(job.id).run();
    return new Response(null, { status: 204 });
  } catch (e) { return errorResponse(e); }
}
