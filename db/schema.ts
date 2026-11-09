import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
// The site is owner-private. A single workspace is also readable by its scoped weekly service.
export const journal = sqliteTable("journal", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  payload: text("payload").notNull(),
  revision: integer("revision").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});
