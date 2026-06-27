import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

export const queueOutboxTable = pgTable("queue_outbox", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  sourceDocumentId: text("source_document_id"),
  queueName: text("queue_name").notNull(),
  jobId: text("job_id").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull(),
  attempts: integer("attempts").notNull(),
  lastErrorCode: text("last_error_code"),
  lastErrorMessage: text("last_error_message"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull()
});

export type QueueOutboxRow = InferSelectModel<typeof queueOutboxTable>;
export type NewQueueOutboxRow = InferInsertModel<typeof queueOutboxTable>;
