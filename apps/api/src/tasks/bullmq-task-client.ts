import { Queue, type DefaultJobOptions, type RedisOptions } from "bullmq";

import {
  createDeterministicJobId,
  getQueueDefinition,
  jobPayloadSchemas,
  jobQueueNames,
  type ImportNormalizationJobPayload,
  type JobPayload,
  type JobQueueName,
  type OutboxPublishJobPayload
} from "@persona-agent/contracts";
import type { ApiTaskClient } from "./task-client.js";

export interface BullMqTaskClientOptions {
  redisUrl: string;
  prefix?: string;
}

export interface BullMqTaskClient extends ApiTaskClient {
  getQueue(queueName: JobQueueName): Queue;
}

export function createBullMqTaskClient(options: BullMqTaskClientOptions): BullMqTaskClient {
  const connection = redisConnectionOptions(options.redisUrl);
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
        connection,
        ...(options.prefix ? { prefix: options.prefix } : {}),
        defaultJobOptions: defaultJobOptionsFor(queueName)
      });
      queues.set(queueName, queue);
      return queue;
    },

    enqueueImportNormalization(payload: ImportNormalizationJobPayload) {
      return this.enqueue("import-normalization", payload);
    },

    enqueueOutboxPublish(payload: OutboxPublishJobPayload) {
      return this.enqueue("outbox-publish", payload);
    },

    async enqueue(queueName, payload) {
      const schema = jobPayloadSchemas[queueName];
      const parsed = schema.parse(payload) as JobPayload<typeof queueName>;
      const jobId = createDeterministicJobId(queueName, parsed);
      try {
        await this.getQueue(queueName).add(queueName, parsed, { ...defaultJobOptionsFor(queueName), jobId });
        return {
          queueName,
          jobId,
          enqueued: true,
          dependencyStatus: "ready",
          recoverability: "none"
        };
      } catch (error) {
        if (isDependencyUnavailable(error)) {
          return {
            queueName,
            jobId,
            enqueued: false,
            dependencyStatus: "dependency_unavailable",
            recoverability: "retry"
          };
        }
        throw error;
      }
    },

    async close() {
      for (const queue of queues.values()) {
        await queue.close();
      }
    }
  };
}

function redisConnectionOptions(redisUrl: string): RedisOptions {
  const parsed = new URL(redisUrl);
	return {
		host: parsed.hostname,
		port: parsed.port ? Number(parsed.port) : 6379,
		...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
		...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
		...(parsed.pathname && parsed.pathname !== "/" ? { db: Number(parsed.pathname.slice(1)) } : {}),
		maxRetriesPerRequest: null
	};
}

function defaultJobOptionsFor(queueName: JobQueueName): DefaultJobOptions {
  const definition = getQueueDefinition(queueName);
  return {
    attempts: definition.attempts,
    backoff: definition.backoff === "fixed" ? { type: "fixed", delay: 1_000 } : { type: "exponential", delay: 1_000 },
    removeOnComplete: definition.retention.completed,
    removeOnFail: definition.retention.failed
  };
}

function isDependencyUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = "code" in error ? String(error.code) : "";
  return ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN"].includes(code);
}
