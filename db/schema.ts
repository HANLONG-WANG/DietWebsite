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
