import { env } from "cloudflare:workers";
import { HttpError } from "./storage";

export async function jpegBuffers(files: FormDataEntryValue[]) {
  if (files.length > 4) throw new HttpError(400, "每项最多 4 张照片");
  const buffers: ArrayBuffer[] = [];
  for (const file of files) {
    if (typeof file === "string" || file.size > 3 * 1024 * 1024)
      throw new HttpError(400, "每张照片最多 3 MB");
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255)
      throw new HttpError(400, "图片需要使用 JPEG 格式");
    buffers.push(buffer);
  }
  return buffers;
}
export async function storeImages(prefix: string, buffers: ArrayBuffer[]) {
  const keys = buffers.map((_, i) => `${prefix}/${i}.jpg`);
  try {
    for (const [i, buffer] of buffers.entries())
      await env.BUCKET!.put(keys[i], buffer, { httpMetadata: { contentType: "image/jpeg" } });
  } catch (error) {
    await env.BUCKET!.delete(keys);
    throw error;
  }
  return keys;
}
export async function readImage(key: string | undefined) {
  const object = key && await env.BUCKET!.get(key);
  if (!object) throw new HttpError(404, "图片不存在");
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store", "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff",
  } });
}
