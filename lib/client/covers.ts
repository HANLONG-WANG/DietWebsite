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

/** Turns a photo the user picked into a stored cover and returns its id. */
export async function uploadCover(file: File): Promise<string> {
  const [id] = await uploadCovers([await coverFile(await preparePhoto(file))]);
  return id;
}
