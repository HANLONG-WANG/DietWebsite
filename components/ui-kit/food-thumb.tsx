"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { Entry, Food, State } from "@/lib/types";
import { uploadCover } from "@/lib/client/covers";
import { useLightbox } from "./lightbox";

/** A food being tried out keeps its photo as a data URL in place of an id. */
export const coverUrl = (id: string) => (id.startsWith("data:") ? id : `/api/food-covers?id=${id}`);
type Picture = { src: string; images: string[] };

/**
 * The cover of an entry: its own photo, else the photo of the batch it was taken from, else the cover of the
 * library food or recipe it came from (directly or through that batch).
 */
function entryCover(entry: Entry, state: Pick<State, "foods" | "batches">): string | undefined {
  const batch = entry.take && state.batches?.find((b) => b.id === entry.take!.batch);
  const id = entry.foodId ?? batch?.recipeId;
  return entry.cover ?? batch?.cover ?? (id ? state.foods.find((f) => f.id === id)?.cover : undefined);
}

/** What to show beside a journal entry: its cover, else the photos it was recognized from. */
export function entryPicture(
  entry: Entry,
  state: Pick<State, "foods" | "batches">,
  jobs: { id: string; images: string[] }[],
): Picture | null {
  const cover = entryCover(entry, state);
  if (cover) return { src: coverUrl(cover), images: [coverUrl(cover)] };
  const job = entry.id.startsWith("photo-") && jobs.find((j) => entry.id.startsWith(`photo-${j.id}-`));
  return job && job.images.length ? { src: job.images[0], images: job.images } : null;
}

export const foodPicture = (food: Food): Picture | null =>
  food.cover ? { src: coverUrl(food.cover), images: [coverUrl(food.cover)] } : null;

// Stable per name, so the same food always gets the same colour.
function tone(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % 6;
}

/** First letter, digit or CJK character of the name. */
const initial = (name: string) => name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "食";

/** The first character on a colour; with `onUpload`, tapping it picks a photo and hands back its cover id. */
function Placeholder({ name, onUpload, store = uploadCover }: { name: string; onUpload?: (cover: string) => void; store?: (file: File) => Promise<string> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const className = `food-thumb food-thumb-empty tone-${tone(name)}`;
  if (!onUpload)
    return (
      <span className={className} aria-hidden="true">
        {initial(name)}
      </span>
    );
  async function upload(file: File) {
    setBusy(true);
    try {
      onUpload!(await store(file));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "照片上传失败，请重试");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={`${className} food-thumb-upload`}
        aria-label={`为「${name}」上传照片`}
        title="上传照片"
        disabled={busy}
        aria-busy={busy}
        onClick={() => input.current?.click()}
      >
        {initial(name)}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
    </>
  );
}

/**
 * A square picture of a food. With `zoom`, tapping it opens the full-size viewer; with `onUpload`, tapping the
 * placeholder of a food without a picture uploads one (or keeps it where `store` puts it).
 */
export function FoodThumb({
  name,
  picture,
  zoom = true,
  onUpload,
  store,
}: {
  name: string;
  picture: Picture | null;
  zoom?: boolean;
  onUpload?: (cover: string) => void;
  store?: (file: File) => Promise<string>;
}) {
  const lightbox = useLightbox(picture?.images ?? [], name);
  if (!picture) return <Placeholder name={name} onUpload={onUpload} store={store} />;
  const img = <img src={picture.src} alt="" loading="lazy" />;
  if (!zoom) return <span className="food-thumb">{img}</span>;
  return (
    <>
      <button type="button" className="food-thumb" aria-label={`查看「${name}」的照片`} onClick={(e) => lightbox.open(0, e.currentTarget)}>
        {img}
      </button>
      {lightbox.view}
    </>
  );
}
