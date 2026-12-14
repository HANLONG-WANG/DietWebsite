import { env } from "cloudflare:workers";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import { serviceIdentity } from "../../../lib/service-identity";
import {
  errorResponse,
  HttpError,
  readDay,
  mutateDay,
  initializeJournal,
  writeAuxiliary,
  sameOrigin,
} from "../../../lib/storage";
import { localClock } from "../../../lib/meal-time";
import { clockTime, date, mealSchema, photoResult } from "../../../lib/validation";
import { imageKeys, uploadedBatches } from "../../../lib/photo-batches";
import {
  coverKey,
  deleteImages,
  jpegBuffers,
  readImage,
  storeImages,
} from "../../../lib/uploaded-images";
import { lockedDayMessage } from "../../../lib/day-lock";
import {
  completeFood,
  describe,
  describeWithEntries,
  findJob,
  pendingFood,
  pendingLibrary,
  type Job,
  type Supplement,
} from "../../../lib/food-recognition";
import { today } from "../../../lib/model";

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
      if (index === null) return json(await describeWithEntries(job));
      const key = /^\d+$/.test(index) && JSON.parse(job.images)[Number(index)];
      return await readImage(key || undefined);
    }
    if (params.get("purpose") === "library") {
      const user = await getChatGPTUser();
      if (!user) throw new HttpError(401, "请先登录");
      return json({ jobs: await pendingLibrary(user.userId) });
    }
    const day = params.get("day");
    if (day !== null && !date.safeParse(day).success)
      throw new HttpError(400, "日期无效");
    if (!day)
      return json({
        instructions: "/photo-agent.md",
        ...(await pendingFood(owner, params.get("after") ?? "")),
      });
    const { results } = await env
      .DB!.prepare(
        "SELECT * FROM food_photos WHERE day=? AND purpose='journal' AND (? IS NULL OR owner_id=?) ORDER BY created_at",
      )
      .bind(day, owner, owner)
      .all<Job>();
    return json({
      instructions: "/photo-agent.md",
      jobs: results.map(describe),
      next: null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再上传照片");
    const form = await request.formData();
    if (form.has("supplement")) return json(await supplement(form, user.userId));
    const parsed = z
      .object({
        id: z.string().uuid(),
        day: date,
        meal: mealSchema,
        time: clockTime.optional(),
        timeSource: z.enum(["manual", "exif", "upload"]).optional(),
        mealGroup: z.string().min(1).max(100).optional(),
        note: z.string().trim().max(1000).optional(),
        grouping: z.enum(["food", "split"]).optional(),
        purpose: z.enum(["journal", "library"]).optional(),
      })
      .safeParse({
        ...Object.fromEntries(form),
        // A library photo belongs to no day or meal; the row still needs both columns.
        ...(form.get("purpose") === "library" ? { day: today(), meal: "snack" } : {}),
      });
    const files = form.getAll("photos");
    if (!parsed.success || (!files.length && !form.has("batch")))
      throw new HttpError(400, "请选择日期、餐次，并添加至少一张照片");
    const { id, day, meal } = parsed.data;
    const library = parsed.data.purpose === "library";
    // Older uploaders omitted both fields for whole-meal photos.
    const grouping = parsed.data.grouping ?? (parsed.data.note === undefined ? "legacy" : "food");
    const current = await readDay(user.userId, day);
    const existing = await env
      .DB!.prepare("SELECT * FROM food_photos WHERE id=?")
      .bind(id)
      .first<Job>();
    if (existing) return json(describe(await findJob(id, user.userId)));
    if (!library && current.day?.complete) throw new HttpError(409, lockedDayMessage(day));
    const batches = await uploadedBatches(form, user.userId, id, "food-photos");
    const keys = batches.length
      ? imageKeys("food-photos", batches)
      : await storeImages(
          `food-photos/${crypto.randomUUID()}`,
          await jpegBuffers(files),
        );
    // Recheck at insertion because the day may have been locked during upload.
    const insert = env
      .DB!.prepare(
        `INSERT OR IGNORE INTO food_photos(id,owner_id,day,meal,images,created_at,note,grouping,meal_time,time_source,meal_group,purpose)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM journal WHERE owner_id=?) AND (?='library' OR COALESCE((SELECT json_extract(data,'$.complete') FROM days WHERE date=?),0)=0)`,
      )
      .bind(
        id,
        user.userId,
        day,
        meal,
        JSON.stringify(keys),
        new Date().toISOString(),
        parsed.data.note ?? null,
        grouping,
        parsed.data.time ?? localClock(new Date()),
        parsed.data.timeSource ?? "upload",
        parsed.data.mealGroup ?? id,
        library ? "library" : "journal",
        user.userId,
        library ? "library" : "journal",
        day,
      );
    const [, inserted] = await env.DB!.batch([
      initializeJournal(user.userId),
      insert,
      env
        .DB!.prepare(
          "UPDATE journal SET revision=revision+1,updated_at=? WHERE id='personal' AND changes()=1",
        )
        .bind(new Date().toISOString()),
      env
        .DB!.prepare(
          "DELETE FROM photo_batches WHERE id IN (SELECT value FROM json_each(?)) AND changes()=1",
        )
        .bind(JSON.stringify(batches.map((b) => b.set))),
    ]);
    if (!inserted.meta.changes) {
      if (!batches.length) await deleteImages(keys);
      const retry = await env
        .DB!.prepare("SELECT id FROM food_photos WHERE id=?")
        .bind(id)
        .first();
      if (!retry) throw new HttpError(409, lockedDayMessage(day));
    }
    return json(describe(await findJob(id, user.userId)));
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Adds photos or text to a job and sends it back for recognition. Its entries are updated
 * in place afterwards; nothing is recorded twice.
 */
async function supplement(form: FormData, owner: string) {
  const id = z.string().uuid().parse(form.get("supplement"));
  const note = z.string().trim().max(1000).parse(form.get("note") ?? "");
  const job = await findJob(id, owner);
  if (job.purpose !== "journal") throw new HttpError(400, "只能为饮食记录补充资料");
  if ((await readDay(owner, job.day)).day?.complete) throw new HttpError(409, lockedDayMessage(job.day));
  const files = form.getAll("photos");
  const batches = await uploadedBatches(form, owner, id, "food-photos");
  const added = batches.length
    ? imageKeys("food-photos", batches)
    : files.length
      ? await storeImages(`food-photos/${crypto.randomUUID()}`, await jpegBuffers(files))
      : [];
  if (!added.length && !note) throw new HttpError(400, "请添加照片、链接或文字说明");
  const images: string[] = JSON.parse(job.images);
  const entry: Supplement = { at: new Date().toISOString(), note: note || null, imageStart: images.length, imageCount: added.length };
  const list: Supplement[] = [...JSON.parse(job.supplements ?? "[]"), entry];
  const [update] = await env.DB!.batch([
    env.DB!.prepare(
      `UPDATE food_photos SET images=?, supplements=?, reprocess=CASE WHEN completed_at IS NULL THEN reprocess ELSE 1 END,
       completed_at=NULL WHERE id=? AND owner_id=? AND images=? AND deleting=0
       AND COALESCE((SELECT json_extract(data,'$.complete') FROM days WHERE date=?),0)=0`,
    ).bind(JSON.stringify([...images, ...added]), JSON.stringify(list), id, owner, job.images, job.day),
    env.DB!.prepare("UPDATE journal SET revision=revision+1,updated_at=? WHERE id='personal' AND changes()=1").bind(new Date().toISOString()),
    env.DB!.prepare("DELETE FROM photo_batches WHERE id IN (SELECT value FROM json_each(?)) AND changes()=1").bind(JSON.stringify(batches.map((b) => b.set))),
  ]);
  if (!update.meta.changes) {
    if (!batches.length) await deleteImages(added);
    throw new HttpError(409, "这组照片刚刚被修改，请刷新后重试");
  }
  return describe(await findJob(id, owner));
}

export async function PUT(request: Request) {
  try {
    sameOrigin(request);
    const owner = await serviceIdentity();
    const body = photoResult.safeParse(await request.json());
    if (!body.success)
      throw new HttpError(400, "请提供有效的照片编号、食物、热量和估算依据");
    return json(await completeFood(owner, body.data));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再删除食品");
    const params = new URL(request.url).searchParams;
    const id = params.get("id"),
      entryId = params.get("entryId");
    if (!z.string().uuid().safeParse(id).success)
      throw new HttpError(400, "照片编号无效");
    if (entryId !== null && entryId.match(/^photo-(.+)-\d+$/)?.[1] !== id)
      throw new HttpError(400, "食品编号无效");

    const db = env.DB!;
    const job = await db
      .prepare("SELECT * FROM food_photos WHERE id=? AND owner_id=?")
      .bind(id, user.userId)
      .first<Job>();
    if (!job) {
      // A restored backup may contain a recognized entry whose source job has since been removed.
      const day = params.get("day");
      if (entryId && date.safeParse(day).success)
        await mutateDay(user.userId, day!, (d) => {
          if (d.complete)
            throw new HttpError(409, lockedDayMessage(d.date), {
              locked: true,
            });
          d.entries = d.entries.filter((e) => e.id !== entryId);
        });
      return new Response(null, { status: 204 });
    }

    if (!job.deleting && job.purpose === "library") {
      await writeAuxiliary(db.prepare("UPDATE food_photos SET deleting=1 WHERE id=?").bind(job.id));
    } else if (!job.deleting) {
      const belongs = (e: { id: string }) =>
        e.id.startsWith(`photo-${job.id}-`);
      const updated = await mutateDay(user.userId, job.day, (d) => {
        if (d.complete)
          throw new HttpError(409, lockedDayMessage(job.day), { locked: true });
        d.entries = d.entries.filter((e) =>
          entryId ? e.id !== entryId : !belongs(e),
        );
        if (entryId && d.entries.some(belongs)) return;
        return {
          statements: (guard, date) => [
            db
              .prepare(
                `UPDATE food_photos SET deleting=1 WHERE id=? AND ${guard}`,
              )
              .bind(job.id, date),
          ],
        };
      });
      if (entryId && updated.entries.some(belongs))
        return new Response(null, { status: 204 });
    }
    const keys: string[] = JSON.parse(job.images);
    await deleteImages(keys);
    // A cancelled library job also drops the cover thumbnails uploaded with it.
    if (job.purpose === "library") await deleteImages(keys.map((_, i) => coverKey(job.owner_id, `${job.id}-${i}`)));
    await writeAuxiliary(
      db
        .prepare("DELETE FROM food_photos WHERE id=? AND deleting=1")
        .bind(job.id),
    );
    return new Response(null, { status: 204 });
  } catch (e) {
    return errorResponse(e);
  }
}
