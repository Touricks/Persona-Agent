// Worker readiness helpers for Redis ping and BullMQ queue depth visibility.
import type { QueueName } from "@persona-memory/contracts/queue";
import type { BullMqTaskClient, QueueDepth } from "./bullmq-task-client";
import { queueNames } from "./queue-registry";

export interface WorkerReadiness {
  redisPing: string;
  queues: QueueDepth[];
}

// Collects Redis ping and queue depth for every registered queue.
export async function collectWorkerReadiness(taskClient: BullMqTaskClient): Promise<WorkerReadiness> {
  const redisPing = await taskClient.pingRedis();
  const queues = await Promise.all(queueNames.map((queueName: QueueName) => taskClient.getQueueDepth(queueName)));

  return {
    redisPing,
    queues
  };
}
