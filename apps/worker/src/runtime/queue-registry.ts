import { Queue, type DefaultJobOptions, type RedisOptions } from "bullmq";

import {
  createDeterministicJobId,
  getQueueDefinition,
  jobPayloadSchemas,
  jobQueueNames,
  type JobPayload,
  type JobQueueName
} from "@persona-agent/contracts";

export interface QueueEnqueueResult {
  queueName: JobQueueName;
  jobId: string;
  enqueued: boolean;
  dependencyStatus: "ready" | "dependency_unavailable";
  recoverability: "none" | "retry";
}

export interface QueueRuntimeRegistry {
  getQueue(queueName: JobQueueName): Queue;
  enqueue<QueueName extends JobQueueName>(queueName: QueueName, payload: JobPayload<QueueName>): Promise<QueueEnqueueResult>;
  getQueueHealth(queueName: JobQueueName): Promise<{
    queueName: JobQueueName;
    ok: boolean;
    waiting: number;
    active: number;
    delayed: number;
    failed: number;
    completed: number;
    paused: boolean;
  }>;
  close(): Promise<void>;
}

export function createQueueRuntimeRegistry(input: { connection: RedisOptions; prefix?: string }): QueueRuntimeRegistry {
  const registeredQueueNames = new Set(jobQueueNames);
  const queues = new Map<JobQueueName, Queue>();

  return {
    getQueue(queueName) {
      if (!registeredQueueNames.has(queueName)) {
        throw new Error(`Queue ${queueName} is not registered.`);
      }
      const existing = queues.get(queueName);
      if (existing) {
        return existing;
      }
      const queue = new Queue(queueName, {
        connection: input.connection,
        ...(input.prefix ? { prefix: input.prefix } : {}),
        defaultJobOptions: defaultJobOptionsFor(queueName)
      });
      queues.set(queueName, queue);
      return queue;
    },

    async enqueue(queueName, payload) {
      const schema = jobPayloadSchemas[queueName];
      const parsed = schema.parse(payload) as JobPayload<typeof queueName>;
      const jobId = createDeterministicJobId(queueName, parsed);
      const queue = this.getQueue(queueName);
      await queue.add(queueName, parsed, { ...defaultJobOptionsFor(queueName), jobId });
      return {
        queueName,
        jobId,
        enqueued: true,
        dependencyStatus: "ready",
        recoverability: "none"
      };
    },

    async getQueueHealth(queueName) {
      const queue = this.getQueue(queueName);
      const [waiting, active, delayed, failed, completed, paused] = await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getDelayedCount(),
        queue.getFailedCount(),
        queue.getCompletedCount(),
        queue.isPaused()
      ]);
      return { queueName, ok: true, waiting, active, delayed, failed, completed, paused };
    },

    async close() {
      for (const queue of queues.values()) {
        await queue.close();
      }
    }
  };
}

export function defaultJobOptionsFor(queueName: JobQueueName): DefaultJobOptions {
  const definition = getQueueDefinition(queueName);
  return {
    attempts: definition.attempts,
    backoff: backoffFor(definition.backoff),
    removeOnComplete: definition.retention.completed,
    removeOnFail: definition.retention.failed
  };
}

function backoffFor(backoff: "fixed" | "exponential" | "provider-aware-exponential"): NonNullable<DefaultJobOptions["backoff"]> {
  if (backoff === "fixed") {
    return { type: "fixed", delay: 1_000 };
  }
  return { type: "exponential", delay: backoff === "provider-aware-exponential" ? 5_000 : 1_000 };
}
