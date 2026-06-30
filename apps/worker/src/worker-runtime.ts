// BullMQ worker factory that wraps handlers with payload parsing and worker run logging.
import { Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { queueTaskSchema, type QueueName, type QueueTask } from "@persona-memory/contracts/queue";
import type { RedisRuntimeConfig } from "./redis-config";
import { workerNameForTask, workspaceIdForTask } from "./queue-registry";
import { runWithWorkerRunLog, type WorkerRunRepository } from "./worker-run-repository";

export type QueueTaskHandler = (task: QueueTask, job: Job) => Promise<void>;

export interface CreateQueueWorkerInput {
  config: RedisRuntimeConfig;
  queueName: QueueName;
  workerRunRepository: WorkerRunRepository;
  handler: QueueTaskHandler;
}

// Creates a BullMQ worker that parses tasks and records worker_runs before handler execution.
export function createQueueWorker(input: CreateQueueWorkerInput): Worker {
  const connection = new IORedis(input.config.redisUrl, { maxRetriesPerRequest: null });

  return new Worker(
    input.queueName,
    async (job) => {
      const task = queueTaskSchema.parse({
        queueName: input.queueName,
        jobName: job.name,
        payload: job.data
      });
      const jobId = job.id;
      if (jobId === undefined) {
        throw new Error("BullMQ job id is required for worker run logging");
      }

      const workspaceId = workspaceIdForTask(task);
      await runWithWorkerRunLog(
        input.workerRunRepository,
        workspaceId === undefined
          ? {
              queueName: task.queueName,
              jobId,
              workerName: workerNameForTask(task),
              attemptNumber: job.attemptsMade + 1
            }
          : {
              workspaceId,
              queueName: task.queueName,
              jobId,
              workerName: workerNameForTask(task),
              attemptNumber: job.attemptsMade + 1
            },
        async () => input.handler(task, job)
      );
    },
    {
      connection,
      prefix: input.config.keyPrefix
    }
  );
}
