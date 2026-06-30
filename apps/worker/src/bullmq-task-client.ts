// Typed BullMQ task client for PersonaMemory queue publication.
import { Queue, type JobsOptions } from "bullmq";
import IORedis from "ioredis";
import {
  queueTaskSchema,
  type QueueName,
  type QueueTask
} from "@persona-memory/contracts/queue";
import { buildDeterministicJobId, buildQueueTaskIdempotencyKey, queueNames } from "./queue-registry";
import type { RedisRuntimeConfig } from "./redis-config";

export interface EnqueueOptions {
  jobId?: string;
}

export interface EnqueueResult {
  queueName: QueueName;
  jobName: QueueTask["jobName"];
  jobId: string;
  idempotencyKey: string;
}

export interface QueueDepth {
  queueName: QueueName;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed: number;
}

const defaultJobOptions: JobsOptions = {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 1_000
  },
  removeOnComplete: false,
  removeOnFail: false
};

export class BullMqTaskClient {
  private readonly connection: IORedis;
  private readonly queues = new Map<QueueName, Queue>();
  private readonly config: RedisRuntimeConfig;

  // Creates a typed BullMQ client with the configured Redis key prefix.
  constructor(config: RedisRuntimeConfig) {
    this.config = config;
    this.connection = new IORedis(config.redisUrl, { maxRetriesPerRequest: null });
  }

  // Parses and enqueues a task with a deterministic BullMQ job id.
  async enqueue(task: QueueTask, options: EnqueueOptions = {}): Promise<EnqueueResult> {
    const parsed = queueTaskSchema.parse(task);
    const idempotencyKey = buildQueueTaskIdempotencyKey(parsed);
    const jobId = options.jobId ?? buildDeterministicJobId(parsed);
    const queue = this.getQueue(parsed.queueName);

    await queue.add(parsed.jobName, parsed.payload, {
      ...defaultJobOptions,
      jobId
    });

    return {
      queueName: parsed.queueName,
      jobName: parsed.jobName,
      jobId,
      idempotencyKey
    };
  }

  // Returns BullMQ queue depth metrics for readiness and tests.
  async getQueueDepth(queueName: QueueName): Promise<QueueDepth> {
    const counts = await this.getQueue(queueName).getJobCounts("waiting", "active", "delayed", "failed", "completed");
    return {
      queueName,
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      delayed: counts.delayed ?? 0,
      failed: counts.failed ?? 0,
      completed: counts.completed ?? 0
    };
  }

  // Pings Redis through the queue client connection.
  async pingRedis(): Promise<string> {
    return await this.connection.ping();
  }

  // Removes all jobs in every registered queue; intended for isolated integration tests.
  async obliterateAllQueues(): Promise<void> {
    await Promise.all(
      queueNames.map(async (queueName) => {
        const queue = this.getQueue(queueName);
        await queue.obliterate({ force: true });
      })
    );
  }

  // Closes queues and Redis connections owned by the client.
  async close(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    await this.connection.quit();
  }

  // Returns or creates the BullMQ queue for a known queue name.
  private getQueue(queueName: QueueName): Queue {
    const existing = this.queues.get(queueName);
    if (existing !== undefined) {
      return existing;
    }

    const queue = new Queue(queueName, {
      connection: this.connection,
      prefix: this.config.keyPrefix
    });
    this.queues.set(queueName, queue);
    return queue;
  }
}
