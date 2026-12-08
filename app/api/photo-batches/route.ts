import { env } from "cloudflare:workers";
import { z } from "zod";
import { getChatGPTUser } from "../../chatgpt-auth";
import {
  errorResponse,
  HttpError,
  sameOrigin,
  writeAuxiliary,
} from "../../../lib/storage";
import { cleanAbandonedBatches } from "../../../lib/photo-batches";
import { jpegBuffers, storeImages } from "../../../lib/uploaded-images";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await getChatGPTUser();
    if (!user) throw new HttpError(401, "请先登录再上传");
    const form = await request.formData();
    const input = z
      .object({ kind: z.enum(["food-photos", "rides"]), id: z.string().uuid() })
      .safeParse(Object.fromEntries(form));
    if (!input.success) throw new HttpError(400, "照片资料无效");
    const owner = await env
      .DB!.prepare("SELECT owner_id FROM journal WHERE id='personal'")
      .first<string>("owner_id");
    if (owner && owner !== user.userId)
      throw new HttpError(403, "此网站仅限所有者访问");
    await cleanAbandonedBatches();
    const buffers = await jpegBuffers(form.getAll("photos"));
    if (!buffers.length) throw new HttpError(400, "请选择照片");
    const set = crypto.randomUUID(),
      { kind, id } = input.data;
    // Register first so interrupted writes can also be collected.
    const insert = env
      .DB!.prepare(
        `INSERT INTO photo_batches(id,owner_id,job_id,kind,count,created_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM journal WHERE id='personal' AND owner_id=?)`,
      )
      .bind(
        set,
        user.userId,
        id,
        kind,
        buffers.length,
        new Date().toISOString(),
        user.userId,
      );
    if (!(await writeAuxiliary(insert, user.userId)).meta.changes)
      throw new HttpError(403, "此网站仅限所有者访问");
    await storeImages(`${kind}/${set}`, buffers);
    return Response.json({ set });
  } catch (e) {
    return errorResponse(e);
  }
}
