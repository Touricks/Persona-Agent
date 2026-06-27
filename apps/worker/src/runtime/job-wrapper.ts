import { UnrecoverableError, type Job } from "bullmq";

import { jobPayloadSchemas, type JobQueueName } from "@persona-agent/contracts";
import { classifyQueueError } from "./retry-classification.js";

export type QueueJobHandler<Payload = unknown> = (payload: Payload, job: Job) => Promise<void>;

export function createQueueJobProcessor<QueueName extends JobQueueName>(
  queueName: QueueName,
  handler: QueueJobHandler
) {
  return async (job: Job): Promise<void> => {
    try {
      const parsed = jobPayloadSchemas[queueName].parse(job.data);
      await handler(parsed, job);
    } catch (error) {
      const classification = classifyQueueError(error);
      if (!classification.retryable) {
        throw new UnrecoverableError(classification.reason);
      }
      throw error;
    }
  };
}
