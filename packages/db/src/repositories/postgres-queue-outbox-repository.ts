import type { QueryResultRow } from "pg";

import type { DatabaseRuntime } from "../client.js";
import type { QueueOutboxRow } from "../schema/queue.js";
import type { QueueOutboxFailureInput, QueueOutboxRepository } from "./queue-outbox-repository.js";

export function createPostgresQueueOutboxRepository(database: DatabaseRuntime): QueueOutboxRepository {
  return {
    async createOutboxEntry(input) {
      const result = await database.pool.query<QueueOutboxQueryRow>(
        `
          insert into queue_outbox (
            id, workspace_id, source_document_id, queue_name, job_id, payload, status, attempts,
            last_error_code, last_error_message, published_at, created_at, updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
          on conflict (id) do update
          set updated_at = excluded.updated_at
          returning *
        `,
        [
          input.id,
          input.workspaceId,
          input.sourceDocumentId ?? null,
          input.queueName,
          input.jobId,
          JSON.stringify(input.payload),
          input.status,
          input.attempts,
          input.lastErrorCode ?? null,
          input.lastErrorMessage ?? null,
          input.publishedAt ?? null,
          input.createdAt,
          input.updatedAt
        ]
      );
      const row = result.rows[0];
      if (!row) {
        throw new Error(`Queue outbox entry ${input.id} was not created.`);
      }
      return mapOutboxRow(row);
    },

    async getOutboxEntry(outboxId) {
      const result = await database.pool.query<QueueOutboxQueryRow>("select * from queue_outbox where id = $1", [
        outboxId
      ]);
      return result.rows[0] ? mapOutboxRow(result.rows[0]) : null;
    },

    async listPendingOutboxEntries(limit) {
      const result = await database.pool.query<QueueOutboxQueryRow>(
        `
          select *
          from queue_outbox
          where status in ('pending', 'failed_retryable')
          order by created_at asc
          limit $1
        `,
        [limit]
      );
      return result.rows.map(mapOutboxRow);
    },

    async markOutboxPublishing(outboxId, expectedStatus) {
      const result = await database.pool.query<QueueOutboxQueryRow>(
        `
          update queue_outbox
          set status = 'publishing',
              attempts = attempts + 1,
              updated_at = now()
          where id = $1 and status = $2
          returning *
        `,
        [outboxId, expectedStatus]
      );
      return result.rows[0] ? mapOutboxRow(result.rows[0]) : null;
    },

    async markOutboxSent(outboxId, publishedAt) {
      return updateFinalStatus(database, outboxId, {
        status: "sent",
        publishedAt,
        lastErrorCode: null,
        lastErrorMessage: null
      });
    },

    async markOutboxFailedRetryable(outboxId, error) {
      return updateFailureStatus(database, outboxId, "failed_retryable", error);
    },

    async markOutboxFailedFinal(outboxId, error) {
      return updateFailureStatus(database, outboxId, "failed_final", error);
    }
  };
}

async function updateFailureStatus(
  database: DatabaseRuntime,
  outboxId: string,
  status: "failed_retryable" | "failed_final",
  error: QueueOutboxFailureInput
): Promise<QueueOutboxRow> {
  return updateFinalStatus(database, outboxId, {
    status,
    publishedAt: null,
    lastErrorCode: error.errorCode,
    lastErrorMessage: error.message
  });
}

async function updateFinalStatus(
  database: DatabaseRuntime,
  outboxId: string,
  input: {
    status: "sent" | "failed_retryable" | "failed_final";
    publishedAt: Date | null;
    lastErrorCode: string | null;
    lastErrorMessage: string | null;
  }
): Promise<QueueOutboxRow> {
  const result = await database.pool.query<QueueOutboxQueryRow>(
    `
      update queue_outbox
      set status = $2,
          published_at = $3,
          last_error_code = $4,
          last_error_message = $5,
          updated_at = now()
      where id = $1
      returning *
    `,
    [outboxId, input.status, input.publishedAt, input.lastErrorCode, input.lastErrorMessage]
  );
  if (!result.rows[0]) {
    throw new Error(`Queue outbox entry ${outboxId} was not found.`);
  }
  return mapOutboxRow(result.rows[0]);
}

interface QueueOutboxQueryRow extends QueryResultRow {
  id: string;
  workspace_id: string;
  source_document_id: string | null;
  queue_name: string;
  job_id: string;
  payload: QueueOutboxRow["payload"];
  status: string;
  attempts: number;
  last_error_code: string | null;
  last_error_message: string | null;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapOutboxRow(row: QueueOutboxQueryRow): QueueOutboxRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    sourceDocumentId: row.source_document_id,
    queueName: row.queue_name,
    jobId: row.job_id,
    payload: row.payload,
    status: row.status,
    attempts: row.attempts,
    lastErrorCode: row.last_error_code,
    lastErrorMessage: row.last_error_message,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
