import { jobPayloadSchemas, jobQueueNameSchema, queueOutboxStatusSchema, type ErrorCode } from "@persona-agent/contracts";
import type { QueueOutboxRepository } from "@persona-agent/db";
import { defaultJobOptionsFor, type QueueRuntimeRegistry } from "./queue-registry.js";
import { classifyQueueError } from "./retry-classification.js";

export interface OutboxPublisher {
  publishPending(limit: number): Promise<OutboxPublishSummary>;
  publishOne(outboxId: string): Promise<OutboxPublishResult>;
}

export interface OutboxPublishSummary {
  attempted: number;
  published: number;
  failedRetryable: number;
  failedFinal: number;
}

export interface OutboxPublishResult {
  outboxId: string;
  queueName: string;
  jobId: string;
  status: string;
  published: boolean;
  retryable: boolean;
  errorCode?: ErrorCode;
}

export function createOutboxPublisher(input: {
  repository: QueueOutboxRepository;
  queueRegistry: QueueRuntimeRegistry;
  now?: () => Date;
}): OutboxPublisher {
  const now = input.now ?? (() => new Date());

  return {
    async publishPending(limit) {
      const pending = await input.repository.listPendingOutboxEntries(limit);
      const summary: OutboxPublishSummary = {
        attempted: pending.length,
        published: 0,
        failedRetryable: 0,
        failedFinal: 0
      };
      for (const row of pending) {
        const result = await this.publishOne(row.id);
        if (result.published) {
          summary.published += 1;
        } else if (result.retryable) {
          summary.failedRetryable += 1;
        } else {
          summary.failedFinal += 1;
        }
      }
      return summary;
    },

    async publishOne(outboxId) {
      const current = await input.repository.getOutboxEntry(outboxId);
      if (!current) {
        throw new Error(`Queue outbox entry ${outboxId} was not found.`);
      }
      const currentStatus = queueOutboxStatusSchema.parse(current.status);
      if (currentStatus === "sent") {
        return {
          outboxId,
          queueName: current.queueName,
          jobId: current.jobId,
          status: currentStatus,
          published: false,
          retryable: false
        };
      }

      const publishing = await input.repository.markOutboxPublishing(outboxId, currentStatus);
      if (!publishing) {
        const latest = await input.repository.getOutboxEntry(outboxId);
        return {
          outboxId,
          queueName: current.queueName,
          jobId: current.jobId,
          status: latest?.status ?? current.status,
          published: false,
          retryable: latest?.status !== "failed_final"
        };
      }

      try {
        const queueName = jobQueueNameSchema.parse(publishing.queueName);
        const payload = jobPayloadSchemas[queueName].parse(publishing.payload);
        const queue = input.queueRegistry.getQueue(queueName);
        await queue.add(queueName, payload, { ...defaultJobOptionsFor(queueName), jobId: publishing.jobId });
        const sent = await input.repository.markOutboxSent(outboxId, now());
        return {
          outboxId,
          queueName,
          jobId: sent.jobId,
          status: sent.status,
          published: true,
          retryable: false
        };
      } catch (error) {
        const classification = classifyQueueError(error);
        const failure = {
          errorCode: classification.errorCode,
          message: classification.reason,
          recoverability: classification.recoverability,
          occurredAt: now()
        };
        const failed = classification.retryable
          ? await input.repository.markOutboxFailedRetryable(outboxId, failure)
          : await input.repository.markOutboxFailedFinal(outboxId, failure);
        return {
          outboxId,
          queueName: failed.queueName,
          jobId: failed.jobId,
          status: failed.status,
          published: false,
          retryable: classification.retryable,
          errorCode: classification.errorCode
        };
      }
    }
  };
}
