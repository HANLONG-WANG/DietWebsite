import type { Batch, Entry, Food } from "@/lib/types";

/** Everything an editor decides about an entry; the journal adds id, meal and time. */
export type Draft = Omit<Entry, "id" | "meal" | "mealTime" | "mealGroup" | "templateKey" | "note">;
export type KitchenActions = {
  /** Adds a new entry, or replaces the entry being edited. */
  record: (draft: Draft, favorite?: Food) => void;
  putBatch: (before: Batch | null, after: Batch) => void;
  putFood: (before: Food | null, after: Food) => void;
  done: (message?: string) => void;
  /**
   * Set while trying a food out: the actions above keep everything in this browser until the trial is booked.
   * `pots` names the meal whose trial cooks a batch that is not in stock yet, by batch id.
   */
  trial?: { pots: Record<string, string> };
};
