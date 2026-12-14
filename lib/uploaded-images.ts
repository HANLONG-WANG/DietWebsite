import { env } from "cloudflare:workers";
import { HttpError } from "./storage";

// Motion JPEG photos can have a movie after the primary JPEG. Walk markers
// rather than searching for FF D9 inside an EXIF thumbnail or another segment.
function stillJpeg(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)
    throw new HttpError(400, "图片需要使用 JPEG 格式");
  let offset = 2;
  while (offset < bytes.length) {
    const start = bytes.indexOf(0xff, offset);
    if (start < 0) break;
    offset = start + 1;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9) return offset === bytes.length ? buffer : buffer.slice(0, offset);
    // Entropy-coded scans use FF 00 for literal FF and standalone restart markers.
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = bytes[offset] * 256 + bytes[offset + 1];
    if (length < 2) break;
    offset += length;
  }
  throw new HttpError(400, "JPEG 图片不完整，请重新选择照片");
}

export async function jpegBuffers(files: FormDataEntryValue[]) {
  const buffers: ArrayBuffer[] = [];
  for (const file of files) {
    if (typeof file === "string" || file.size > 3 * 1024 * 1024)
      throw new HttpError(400, "每张照片最多 3 MB");
    buffers.push(stillJpeg(await file.arrayBuffer()));
  }
  return buffers;
}
export async function storeImages(prefix: string, buffers: ArrayBuffer[]) {
  const keys = buffers.map((_, i) => `${prefix}/${i}.jpg`);
  try {
    for (const [i, buffer] of buffers.entries())
      await env.BUCKET!.put(keys[i], buffer, { httpMetadata: { contentType: "image/jpeg" } });
  } catch (error) {
    await deleteImages(keys);
    throw error;
  }
  return keys;
}
export async function readImage(key: string | undefined, cache = "private, no-store") {
  const object = key && await env.BUCKET!.get(key);
  if (!object) throw new HttpError(404, "图片不存在");
  return new Response(object.body, { headers: {
    "Cache-Control": cache, "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff",
  } });
}

/** Cover pictures of library foods. Ids never get new content, so they can be cached. */
export const coverKey = (owner: string, id: string) => `covers/${owner}/${id}.jpg`;

export async function deleteImages(keys: string[]) {
  for (let i = 0; i < keys.length; i += 500) await env.BUCKET!.delete(keys.slice(i, i + 500));
}
