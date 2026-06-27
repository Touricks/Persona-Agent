import type { ErrorCode, Recoverability, JobQueueName } from "@persona-agent/contracts";

export interface RedisReadinessInput {
  ok: boolean;
  recoverability: Recoverability;
  errorCode?: ErrorCode;
  redisUrl?: string;
}

export interface QueueHealthSnapshot {
  queueName: JobQueueName;
  ok: boolean;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  completed?: number;
  paused?: boolean;
}

export interface WorkerReadinessSnapshot {
  queueName: JobQueueName;
  registered: boolean;
  running: boolean;
}

export interface QueueEventsReadinessSnapshot {
  queueName: JobQueueName;
  running: boolean;
}

export interface QueueRuntimeReadinessInput {
  redis: RedisReadinessInput;
  queues: QueueHealthSnapshot[];
  workers: WorkerReadinessSnapshot[];
  queueEvents: QueueEventsReadinessSnapshot[];
  outboxPublisher: {
    registered: boolean;
    running: boolean;
  };
  checkedAt: string;
}

export interface QueueReadinessReport {
  ok: boolean;
  checkedAt: string;
  dependencies: {
    redis: RedisReadinessInput & { redactedUrl?: string };
    queues: QueueHealthSnapshot[];
    workers: WorkerReadinessSnapshot[];
    queueEvents: QueueEventsReadinessSnapshot[];
    outboxPublisher: {
      registered: boolean;
      running: boolean;
    };
  };
}

export function createQueueReadinessReport(input: QueueRuntimeReadinessInput): QueueReadinessReport {
  const redis = {
    ok: input.redis.ok,
    recoverability: input.redis.recoverability,
    ...(input.redis.errorCode ? { errorCode: input.redis.errorCode } : {}),
    ...(input.redis.redisUrl ? { redactedUrl: redactRedisUrl(input.redis.redisUrl) } : {})
  };

  return {
    ok:
      redis.ok &&
      input.queues.every((queue) => queue.ok) &&
      input.workers.every((worker) => worker.registered && worker.running) &&
      input.outboxPublisher.registered,
    checkedAt: input.checkedAt,
    dependencies: {
      redis,
      queues: input.queues,
      workers: input.workers,
      queueEvents: input.queueEvents,
      outboxPublisher: input.outboxPublisher
    }
  };
}

export function redactRedisUrl(value: string): string {
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    return url.toString().replace(/\/$/, url.pathname === "/" ? "" : "/");
  } catch {
    return "[redacted-redis-url]";
  }
}
