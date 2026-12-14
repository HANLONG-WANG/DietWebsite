import {
  sqliteTable,
  text,
  integer,
  real,
  index,
} from "drizzle-orm/sqlite-core";
// The site is owner-private. A single workspace is also readable by its scoped weekly service.
export const journal = sqliteTable("journal", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

// Immutable source of the first split, including the original revision and owner.
export const journalSplitBackup = sqliteTable("journal_split_backup", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const foodPhotos = sqliteTable("food_photos", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  day: text("day").notNull(),
  meal: text("meal").notNull(),
  note: text("note"),
  mealTime: text("meal_time"),
  timeSource: text("time_source"),
  mealGroup: text("meal_group"),
  grouping: text("grouping", { enum: ["food", "split", "legacy"] }).notNull().default("food"),
  images: text("images").notNull(),
  createdAt: text("created_at").notNull(),
  deleting: integer("deleting").notNull().default(0),
  completedAt: text("completed_at"),
  // "library" jobs create a food library entry and belong to no day or meal.
  purpose: text("purpose", { enum: ["journal", "library"] }).notNull().default("journal"),
  // JSON list of evidence the user added later: [{ at, note, imageStart, imageCount }].
  supplements: text("supplements"),
  // Set when a recognized job is sent back with new evidence; results then update its entries in place.
  reprocess: integer("reprocess").notNull().default(0),
});

// Each staged batch belongs to one upload and becomes visible with the final record.
export const photoBatches = sqliteTable("photo_batches", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  jobId: text("job_id").notNull(),
  kind: text("kind").notNull(),
  count: integer("count").notNull(),
  createdAt: text("created_at").notNull(),
});
export const rideTextChunks = sqliteTable("ride_text_chunks", {
  id: text("id").primaryKey(),
  body: text("body").notNull(),
});

export const recognitionSubscriptions = sqliteTable(
  "recognition_subscriptions",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    url: text("url").notNull(),
    secret: text("secret").notNull(),
    previousSecret: text("previous_secret"),
    rotationUntil: integer("rotation_until"),
    verifiedAt: integer("verified_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
);

export const days = sqliteTable("days", {
  date: text("date").primaryKey(),
  data: text("data").notNull(),
  version: integer("version").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});
export const weights = sqliteTable("weights", {
  date: text("date").primaryKey(),
  id: text("id").notNull(),
  kg: real("kg").notNull(),
  note: text("note").notNull(),
});
export const dailyReviews = sqliteTable(
  "daily_reviews",
  {
    id: text("id").primaryKey(),
    day: text("day").notNull(),
    data: text("data").notNull(),
  },
  (table) => [index("daily_reviews_day").on(table.day)],
);
export const weeklyReviews = sqliteTable(
  "weekly_reviews",
  {
    id: text("id").primaryKey(),
    week: text("week").notNull(),
    data: text("data").notNull(),
  },
  (table) => [index("weekly_reviews_week").on(table.week)],
);
// Pantry batches. Consumption is derived from journal entries; `version` serializes stock writes.
export const foodBatches = sqliteTable("food_batches", {
  id: text("id").primaryKey(),
  data: text("data").notNull(),
  version: integer("version").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});
