import { preparePhoto } from "../prepare-photo";

/** Shrinks a JPEG for use as a cover: long edge at most 800 px, enough for the full-screen view on a phone. */
export async function coverFile(source: Blob): Promise<File> {
  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw Error("封面生成失败，请换一张照片");
    return new File([blob], "cover.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

/** Uploads covers and returns their ids. With `job`, they are the thumbnails of that library photo job. */
export async function uploadCovers(files: File[], job?: string): Promise<string[]> {
  const form = new FormData();
  if (job) form.set("job", job);
  for (const file of files) form.append("photos", file, "cover.jpg");
  const res = await fetch("/api/food-covers", { method: "POST", body: form });
  const body = (await res.json()) as { ids?: string[]; error?: string };
  if (!res.ok || !body.ids) throw Error(body.error || "封面上传失败，请重试");
  return body.ids;
}

/**
 * Turns a photo the user picked into a cover that stays in this browser, for a food that is only being tried out:
 * the picture itself, as a data URL, stands in for the cover id until the trial is booked.
 */
export async function localCover(file: File): Promise<string> {
  const cover = await coverFile(await preparePhoto(file));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(Error("照片读取失败，请换一张"));
    reader.readAsDataURL(cover);
  });
}
/** Uploads every local cover found in `value` and returns the stored id of each. */
export async function uploadLocalCovers(value: unknown): Promise<Map<string, string>> {
  const found = [...new Set(JSON.stringify(value).match(/data:image\/jpeg;base64,[A-Za-z0-9+/=]+/g) ?? [])];
  const ids = new Map<string, string>();
  for (const url of found) {
    const blob = await (await fetch(url)).blob();
    const [id] = await uploadCovers([new File([blob], "cover.jpg", { type: "image/jpeg" })]);
    ids.set(url, id);
  }
  return ids;
}
/** `value` with local covers replaced by their stored ids. */
export function withStoredCovers<T>(value: T, ids: Map<string, string>): T {
  if (!ids.size) return value;
  let text = JSON.stringify(value);
  for (const [url, id] of ids) text = text.replaceAll(url, id);
  return JSON.parse(text);
}

/** Turns a photo the user picked into a stored cover and returns its id. */
export async function uploadCover(file: File): Promise<string> {
  const [id] = await uploadCovers([await coverFile(await preparePhoto(file))]);
  return id;
}
