// Durable outbox publisher that replays Postgres queue intent into BullMQ.
import { queueTaskSchema, type QueueTask } from "@persona-memory/contracts/queue";
import { redactWorkerError, WorkerFinalValidationError } from "./errors";
import type { BullMqTaskClient } from "./bullmq-task-client";
import type { QueueOutboxRepository, QueueOutboxRow } from "./outbox-repository";

export interface PublishPendingOutboxInput {
  repository: QueueOutboxRepository;
  taskClient: BullMqTaskClient;
  batchSize: number;
}

export interface PublishPendingOutboxResult {
  claimed: number;
  published: number;
  failedRetryable: number;
  failedFinal: number;
}

// Publishes pending outbox rows through the typed task client and updates durable state.
export async function publishPendingOutbox(input: PublishPendingOutboxInput): Promise<PublishPendingOutboxResult> {
  const rows = await input.repository.claimPublishable(input.batchSize);
  const result: PublishPendingOutboxResult = {
    claimed: rows.length,
    published: 0,
    failedRetryable: 0,
    failedFinal: 0
  };

  for (const row of rows) {
    try {
      const task = parseOutboxRowTask(row);
      await input.taskClient.enqueue(task, { jobId: row.jobId });
      await input.repository.markSent(row.id);
      result.published += 1;
    } catch (error) {
      const isFinal = error instanceof WorkerFinalValidationError;
      await input.repository.markFailed(row.id, isFinal ? "failed_final" : "failed_retryable", redactWorkerError(error));
      if (isFinal) {
        result.failedFinal += 1;
      } else {
        result.failedRetryable += 1;
      }
    }
  }

  return result;
}

// Parses a durable outbox row into a QueueTask contract.
function parseOutboxRowTask(row: QueueOutboxRow): QueueTask {
  try {
    return queueTaskSchema.parse({
      queueName: row.queueName,
      jobName: row.jobName,
      payload: row.payload
    });
  } catch (error) {
    throw new WorkerFinalValidationError(redactWorkerError(error));
  }
}
