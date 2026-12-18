import { env } from "cloudflare:workers";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import { errorResponse, HttpError, sameOrigin } from "../../../lib/storage";
import { libraryFoods } from "../../../lib/food-recognition";
import { coverId } from "../../../lib/validation";
import { coverKey, deleteImages, jpegBuffers, readImage } from "../../../lib/uploaded-images";

export const dynamic = "force-dynamic";
// Unreferenced covers stay this long so an undone delete or a pending library job keeps its picture.
const GRACE = 7 * 24 * 3600 * 1000;

async function owner() {
  const user = await getChatGPTUser();
  if (!user) throw new HttpError(401, "请先登录");
  return user.userId;
}

export async function GET(request: Request) {
  try {
    const id = coverId.safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success) throw new HttpError(400, "封面编号无效");
    return await readImage(coverKey(await owner(), id.data), "private, max-age=31536000, immutable");
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * Stores cover pictures prepared by the browser. With `job`, the pictures are the thumbnails of a
 * library photo job, one per photo, so recognition can pick one by index.
 */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await owner();
    const form = await request.formData();
    const job = z.string().uuid().optional().parse(form.get("job") ?? undefined);
    const buffers = await jpegBuffers(form.getAll("photos"));
    if (!buffers.length || buffers.length > 30) throw new HttpError(400, "请上传 1～30 张封面");
    const ids = buffers.map((_, i) => (job ? `${job}-${i}` : crypto.randomUUID()));
    for (const [i, buffer] of buffers.entries())
      await env.BUCKET!.put(coverKey(user, ids[i]), buffer, { httpMetadata: { contentType: "image/jpeg" } });
    await collect(user);
    return Response.json({ ids }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Deletes old covers no library food, journal entry or pantry batch refers to any more. */
async function collect(user: string) {
  const { results } = await env
    .DB!.prepare(
      `SELECT json_extract(e.value,'$.cover') AS cover FROM days, json_each(days.data,'$.entries') e
       WHERE json_extract(e.value,'$.cover') IS NOT NULL
       UNION SELECT json_extract(data,'$.cover') FROM food_batches WHERE json_extract(data,'$.cover') IS NOT NULL`,
    )
    .all<{ cover: string }>();
  const ids = [...(await libraryFoods(user)).map((f) => f.cover), ...results.map((r) => r.cover)];
  const used = new Set(ids.filter(Boolean).map((id) => coverKey(user, id!)));
  const stale: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET!.list({ prefix: `covers/${user}/`, cursor });
    for (const o of page.objects)
      if (!used.has(o.key) && Date.now() - o.uploaded.getTime() > GRACE) stale.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  await deleteImages(stale);
}
