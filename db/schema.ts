import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
// The site is owner-private. A single workspace is also readable by its scoped weekly service.
export const journal = sqliteTable("journal", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

export const foodPhotos = sqliteTable("food_photos", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  day: text("day").notNull(),
  meal: text("meal").notNull(),
  note: text("note"), // NULL identifies legacy, ungrouped meal photos.
  images: text("images").notNull(),
  createdAt: text("created_at").notNull(),
  deleting: integer("deleting").notNull().default(0),
  completedAt: text("completed_at"),
});

// Each staged batch belongs to one upload and becomes visible with the final record.
export const photoBatches = sqliteTable("photo_batches", {
  id: text("id").primaryKey(), ownerId: text("owner_id").notNull(), jobId: text("job_id").notNull(),
  kind: text("kind").notNull(), count: integer("count").notNull(), createdAt: text("created_at").notNull(),
});
export const rideTextChunks = sqliteTable("ride_text_chunks", {
  id: text("id").primaryKey(), body: text("body").notNull(),
});

export const recognitionSubscriptions = sqliteTable("recognition_subscriptions", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  url: text("url").notNull(),
  secret: text("secret").notNull(),
  previousSecret: text("previous_secret"),
  rotationUntil: integer("rotation_until"),
  verifiedAt: integer("verified_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});
