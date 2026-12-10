import { localClock } from "./meal-time";

export const photoClocks = new WeakMap<File, string>();

async function originalClock(file: File) {
  const { parse } = await import("exifr");
  // Unsupported containers and stripped metadata simply have no camera clock.
  const tags = await parse(file, { pick: ["DateTimeOriginal", "OffsetTimeOriginal"], reviveValues: false }).catch(() => undefined);
  const stamp = /^(\d{4}):(\d{2}):(\d{2}) ([01]\d|2[0-3]):([0-5]\d):([0-5]\d)/.exec(tags?.DateTimeOriginal ?? "");
  if (!stamp) return;
  const [, y, m, d, h, min, sec] = stamp;
  const offset = tags.OffsetTimeOriginal;
  if (typeof offset === "string" && /^[+-]\d{2}:\d{2}$/.test(offset)) {
    const date = new Date(y + "-" + m + "-" + d + "T" + h + ":" + min + ":" + sec + offset);
    if (Number.isFinite(date.getTime())) return localClock(date);
  }
  return h + ":" + min;
}

function isMovie(file: File) {
  return /\.(mov|mp4)$/i.test(file.name) || /^video\/(quicktime|mp4)$/i.test(file.type);
}

export function selectPhotoFiles(files: File[]) {
  // Exported Live Photos can arrive as a still and a companion movie in either order.
  const stem = (file: File) => file.name.replace(/\.[^.]+$/, "").toLowerCase();
  const stills = new Set(files.filter(file => !isMovie(file)).map(stem));
  return files.filter(file => !(isMovie(file) && stills.has(stem(file))));
}

async function loadStillImage(file: File, url: string) {
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
    return img;
  } catch {
    if (!/\.hei[cf]$/i.test(file.name) && !/^image\/hei[cf](-sequence)?$/i.test(file.type))
      throw Error("无法打开这张图片。");
    const { heicTo } = await import("heic-to/csp");
    return heicTo({ blob: file, type: "bitmap" });
  }
}

export async function preparePhoto(file: File, readMealTime = false) {
  const time = readMealTime ? await originalClock(file) : undefined;
  const url = URL.createObjectURL(file);
  let source: HTMLImageElement | ImageBitmap | HTMLVideoElement | undefined;
  try {
    if (isMovie(file)) {
      const video = document.createElement("video");
      source = video;
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(Error("无法读取动态照片的视频画面，请选择原照片。"));
        video.src = url;
      });
    } else {
      source = await loadStillImage(file, url);
    }

    const width = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const height = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    const scale = Math.min(1, 2400 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.72, 0.55]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= 3 * 1024 * 1024) {
        const jpeg = new File([blob], "photo.jpg", { type: "image/jpeg" });
        if (time) photoClocks.set(jpeg, time);
        return jpeg;
      }
    }
    throw Error("照片过大，请裁切后重试。");
  } finally {
    if (source instanceof HTMLVideoElement) {
      source.removeAttribute("src");
      source.load();
    } else if (source && "close" in source) {
      source.close();
    }
    URL.revokeObjectURL(url);
  }
}
