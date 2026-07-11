// Durable outbox publisher that replays Postgres queue intent into BullMQ.
import { queueTaskSchema, type QueueName, type QueueTask } from "@persona-memory/contracts/queue";
import { redactWorkerError, WorkerFinalValidationError } from "./errors";
import type { BullMqTaskClient } from "./bullmq-task-client";
import type { QueueOutboxRepository, QueueOutboxRow } from "./outbox-repository";

export interface PublishPendingOutboxInput {
  repository: QueueOutboxRepository;
  taskClient: BullMqTaskClient;
  batchSize: number;
  // 094 slice 1 (env WORKER_MAX_QUEUED_JOBS): the max backlog (waiting+delayed) tolerated per queue
  // before this publisher applies backpressure. 0 / undefined = unlimited (historical behavior).
  maxQueuedJobs?: number;
  // 094 fix: delay (ms) applied to a backpressure-skipped row's next_attempt_at so it yields its
  // global-FIFO claim slot for this window instead of being immediately re-claimed. Without it, a
  // saturated queue's oldest rows head-of-line block younger rows of healthy queues every poll.
  // 0 / undefined = immediate re-claim (legacy behavior). dev-worker passes WORKER_OUTBOX_POLL_MS.
  backpressureRequeueDelayMs?: number;
}

export interface PublishPendingOutboxResult {
  claimed: number;
  published: number;
  failedRetryable: number;
  failedFinal: number;
  skippedBackpressure: number;
}

// Publishes pending outbox rows through the typed task client and updates durable state. When a per-queue
// backlog cap is configured, rows targeting a saturated queue are left pending (re-claimed next poll)
// rather than published, dropped, or failed — durable intent is never lost.
export async function publishPendingOutbox(input: PublishPendingOutboxInput): Promise<PublishPendingOutboxResult> {
  const rows = await input.repository.claimPublishable(input.batchSize);
  const result: PublishPendingOutboxResult = {
    claimed: rows.length,
    published: 0,
    failedRetryable: 0,
    failedFinal: 0,
    skippedBackpressure: 0
  };
  const maxQueuedJobs = input.maxQueuedJobs ?? 0;
  // Per-queue backlog counted once per batch and incremented locally as we publish, so a single batch
  // cannot overshoot the cap even when many rows target the same queue.
  const projectedDepths = new Map<QueueName, number>();

  for (const row of rows) {
    if (maxQueuedJobs > 0) {
      let depth = projectedDepths.get(row.queueName);
      if (depth === undefined) {
        const counts = await input.taskClient.getQueueDepth(row.queueName);
        depth = counts.waiting + counts.delayed;
        projectedDepths.set(row.queueName, depth);
      }
      if (depth >= maxQueuedJobs) {
        await input.repository.requeuePending(row.id, input.backpressureRequeueDelayMs ?? 0);
        result.skippedBackpressure += 1;
        console.log(
          JSON.stringify({
            event: "outbox_backpressure_skip",
            queueName: row.queueName,
            outboxId: row.id,
            jobId: row.jobId,
            queueDepth: depth,
            maxQueuedJobs
          })
        );
        continue;
      }
    }

    try {
      const task = parseOutboxRowTask(row);
      await input.taskClient.enqueue(task, { jobId: row.jobId });
      await input.repository.markSent(row.id);
      result.published += 1;
      if (maxQueuedJobs > 0) {
        projectedDepths.set(row.queueName, (projectedDepths.get(row.queueName) ?? 0) + 1);
      }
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
