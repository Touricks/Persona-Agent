import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const workspaceTable = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export type WorkspaceRow = InferSelectModel<typeof workspaceTable>;
export type NewWorkspaceRow = InferInsertModel<typeof workspaceTable>;
