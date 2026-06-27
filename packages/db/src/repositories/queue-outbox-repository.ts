import type { ErrorCode, JobQueueName, QueueOutboxStatus, Recoverability } from "@persona-agent/contracts";
import type { NewQueueOutboxRow, QueueOutboxRow } from "../schema/queue.js";

export interface QueueOutboxFailureInput {
  errorCode: ErrorCode;
  message: string;
  recoverability: Recoverability;
  occurredAt: Date;
}

export interface OutboxPublishResult {
  outboxId: string;
  queueName: JobQueueName;
  jobId: string;
  status: QueueOutboxStatus;
  published: boolean;
  retryable: boolean;
  errorCode?: ErrorCode;
  publishedAt?: Date;
}

export interface QueueOutboxRepository {
  createOutboxEntry(input: NewQueueOutboxRow): Promise<QueueOutboxRow>;
  getOutboxEntry(outboxId: string): Promise<QueueOutboxRow | null>;
  listPendingOutboxEntries(limit: number): Promise<QueueOutboxRow[]>;
  markOutboxPublishing(outboxId: string, expectedStatus: QueueOutboxStatus): Promise<QueueOutboxRow | null>;
  markOutboxSent(outboxId: string, publishedAt: Date): Promise<QueueOutboxRow>;
  markOutboxFailedRetryable(outboxId: string, error: QueueOutboxFailureInput): Promise<QueueOutboxRow>;
  markOutboxFailedFinal(outboxId: string, error: QueueOutboxFailureInput): Promise<QueueOutboxRow>;
}
