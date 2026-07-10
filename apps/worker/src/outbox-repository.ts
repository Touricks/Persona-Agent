// Postgres-backed queue outbox repository for durable BullMQ publication intent.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  queueTaskSchema,
  type QueueJobName,
  type QueueName,
  type QueueTask
} from "@persona-memory/contracts/queue";

export type QueueOutboxStatus = "pending" | "publishing" | "sent" | "failed_retryable" | "failed_final";

export interface QueueOutboxRow {
  id: string;
  workspaceId?: string;
  queueName: QueueName;
  jobName: QueueJobName;
  jobId: string;
  payload: unknown;
  status: QueueOutboxStatus;
  attemptCount: number;
  nextAttemptAt?: Date;
  lastErrorRedacted?: string;
}

export interface InsertPendingOutboxInput {
  id?: string;
  workspaceId?: string;
  task: QueueTask;
  jobId: string;
}

export class QueueOutboxRepository {
  private readonly pool: Pool;

  // Creates an outbox repository over a Postgres pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Inserts a pending outbox row, optionally inside a caller-owned transaction (pass the open
  // PoolClient so the core write and the enqueue intent commit or roll back together — the outbox
  // pattern's whole point). Without a client it inserts through the pool (tests, one-off enqueues).
  async enqueueInTransaction(input: InsertPendingOutboxInput, client?: PoolClient): Promise<QueueOutboxRow> {
    const parsed = queueTaskSchema.parse(input.task);
    const id = input.id ?? `outbox_${randomUUID()}`;
    const queryable = client ?? this.pool;
    const result = await queryable.query<QueueOutboxRowRecord>(
      `INSERT INTO queue_outbox (id, workspace_id, queue_name, job_name, job_id, payload, status)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'pending')
       RETURNING *`,
      [id, input.workspaceId, parsed.queueName, parsed.jobName, input.jobId, JSON.stringify(parsed.payload)]
    );

    return mapQueueOutboxRow(mustFirstRow(result.rows));
  }

  // Claims pending or retryable rows for publication using SKIP LOCKED.
  async claimPublishable(limit: number): Promise<QueueOutboxRow[]> {
    const result = await this.pool.query<QueueOutboxRowRecord>(
      `WITH candidate AS (
         SELECT id
           FROM queue_outbox
          WHERE status IN ('pending', 'failed_retryable')
            AND (next_attempt_at IS NULL OR next_attempt_at <= now())
          ORDER BY created_at ASC
          LIMIT $1
          FOR UPDATE SKIP LOCKED
       )
       UPDATE queue_outbox q
          SET status = 'publishing',
              attempt_count = q.attempt_count + 1,
              updated_at = now()
         FROM candidate
        WHERE q.id = candidate.id
       RETURNING q.*`,
      [limit]
    );

    return result.rows.map(mapQueueOutboxRow);
  }

  // Marks an outbox row sent after BullMQ publication succeeds.
  async markSent(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE queue_outbox
          SET status = 'sent',
              last_error_redacted = NULL,
              next_attempt_at = NULL,
              updated_at = now()
        WHERE id = $1`,
      [id]
    );
  }

  // Reverts a claimed row back to pending without recording an error (092 slice 1 WORKER_MAX_QUEUED_JOBS
  // backpressure): the target queue is at capacity this round, so the row is left publishable for the
  // next poll instead of being lost or marked failed. The claim's attempt_count increment is undone so a
  // backpressure skip never counts as a real publish attempt.
  //
  // delayMs > 0 pushes next_attempt_at into the future so the skipped row yields its global-FIFO claim
  // slot for that window. claimPublishable orders by created_at ASC with no per-queue fairness, so
  // without a delay a saturated queue's oldest rows would be re-claimed and skipped every poll, head-of-
  // line blocking younger rows of other (healthy) queues indefinitely. delayMs = 0 keeps the legacy
  // immediate-re-claim behavior.
  async requeuePending(id: string, delayMs = 0): Promise<void> {
    await this.pool.query(
      `UPDATE queue_outbox
          SET status = 'pending',
              attempt_count = GREATEST(attempt_count - 1, 0),
              last_error_redacted = NULL,
              next_attempt_at = CASE WHEN $2::int > 0 THEN now() + ($2::int * interval '1 millisecond') ELSE NULL END,
              updated_at = now()
        WHERE id = $1`,
      [id, delayMs]
    );
  }

  // Marks an outbox row failed and records a redacted operator-visible error.
  async markFailed(id: string, status: "failed_retryable" | "failed_final", redactedError: string): Promise<void> {
    await this.pool.query(
      `UPDATE queue_outbox
          SET status = $2,
              last_error_redacted = $3,
              next_attempt_at = CASE WHEN $2 = 'failed_retryable' THEN now() + interval '30 seconds' ELSE NULL END,
              updated_at = now()
        WHERE id = $1`,
      [id, status, redactedError]
    );
  }

  // Marks a sent outbox row failed_final after BullMQ retries are exhausted; idempotent by job id.
  async markFailedFinalByJobId(workspaceId: string, jobId: string, redactedError: string): Promise<void> {
    await this.pool.query(
      `UPDATE queue_outbox
          SET status = 'failed_final',
              last_error_redacted = $3,
              next_attempt_at = NULL,
              updated_at = now()
        WHERE workspace_id = $1 AND job_id = $2 AND status <> 'failed_final'`,
      [workspaceId, jobId, redactedError]
    );
  }

  // Finds one outbox row by id.
  async getById(id: string): Promise<QueueOutboxRow | undefined> {
    const result = await this.pool.query<QueueOutboxRowRecord>("SELECT * FROM queue_outbox WHERE id = $1", [id]);
    const row = result.rows[0];
    return row === undefined ? undefined : mapQueueOutboxRow(row);
  }
}

interface QueueOutboxRowRecord {
  id: string;
  workspace_id: string | null;
  queue_name: QueueName;
  job_name: QueueJobName;
  job_id: string;
  payload: unknown;
  status: QueueOutboxStatus;
  attempt_count: number;
  next_attempt_at: Date | null;
  last_error_redacted: string | null;
}

// Maps snake_case Postgres rows into worker runtime row objects.
function mapQueueOutboxRow(row: QueueOutboxRowRecord): QueueOutboxRow {
  const mapped: QueueOutboxRow = {
    id: row.id,
    queueName: row.queue_name,
    jobName: row.job_name,
    jobId: row.job_id,
    payload: row.payload,
    status: row.status,
    attemptCount: row.attempt_count
  };
  if (row.workspace_id !== null) {
    mapped.workspaceId = row.workspace_id;
  }
  if (row.next_attempt_at !== null) {
    mapped.nextAttemptAt = row.next_attempt_at;
  }
  if (row.last_error_redacted !== null) {
    mapped.lastErrorRedacted = row.last_error_redacted;
  }
  return mapped;
}

// Returns the first row from a query that must return one row.
function mustFirstRow<Row>(rows: Row[]): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error("Expected Postgres query to return one row");
  }
  return row;
}
