import { Queue, QueueEvents } from "bullmq";

import { createDatabase, runCoreMigrations, type DatabaseRuntime } from "@persona-agent/db";
import { jobQueueNames, type JobQueueName } from "@persona-agent/contracts";
import { redisConnectionOptions } from "../../apps/worker/src/runtime/redis.js";

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? "postgres://persona_agent:persona_agent@localhost:5433/persona_agent";
}

export function redisUrl(): string {
  return process.env.REDIS_URL ?? "redis://localhost:6380";
}

export async function withMigratedDatabase<T>(fn: (database: DatabaseRuntime) => Promise<T>): Promise<T> {
  const database = createDatabase({ connectionString: databaseUrl() });
  try {
    await runCoreMigrations(database);
    return await fn(database);
  } finally {
    await database.close();
  }
}

export async function resetBullMqQueues(queueNames: readonly JobQueueName[] = jobQueueNames, prefix?: string): Promise<void> {
  const connection = redisConnectionOptions(redisUrl());
  const queues = queueNames.map((queueName) => new Queue(queueName, { connection, ...(prefix ? { prefix } : {}) }));
  try {
    for (const queue of queues) {
      await queue.drain(true);
      await queue.clean(0, 1000, "completed");
      await queue.clean(0, 1000, "failed");
      await queue.clean(0, 1000, "delayed");
      await queue.clean(0, 1000, "wait");
      await queue.clean(0, 1000, "active");
    }
  } finally {
    await Promise.all(queues.map((queue) => queue.close()));
  }
}

export async function createQueueEvents(queueName: JobQueueName, prefix?: string): Promise<QueueEvents> {
  const events = new QueueEvents(queueName, {
    connection: redisConnectionOptions(redisUrl()),
    ...(prefix ? { prefix } : {})
  });
  await events.waitUntilReady();
  return events;
}

export function uniqueWorkspaceId(label: string): string {
  return `ws_${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function uniqueQueuePrefix(label: string): string {
  return `pa-${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
