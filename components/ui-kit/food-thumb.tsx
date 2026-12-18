"use client";
import type { Entry, Food, State } from "@/lib/types";
import { useLightbox } from "./lightbox";

export const coverUrl = (id: string) => `/api/food-covers?id=${id}`;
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

function Placeholder({ name }: { name: string }) {
  return (
    <span className={`food-thumb food-thumb-empty tone-${tone(name)}`} aria-hidden="true">
      {initial(name)}
    </span>
  );
}

/** A square picture of a food. With `zoom`, tapping it opens the full-size viewer. */
export function FoodThumb({ name, picture, zoom = true }: { name: string; picture: Picture | null; zoom?: boolean }) {
  const lightbox = useLightbox(picture?.images ?? [], name);
  if (!picture) return <Placeholder name={name} />;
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
