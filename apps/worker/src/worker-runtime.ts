// BullMQ worker factory that wraps handlers with payload parsing and worker run logging.
import { UnrecoverableError, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import { queueTaskSchema, type QueueName, type QueueTask } from "@persona-memory/contracts/queue";
import type { RedisRuntimeConfig } from "./redis-config";
import { classifyWorkerError, type WorkerFailureClassification } from "./errors";
import { workerNameForTask, workspaceIdForTask } from "./queue-registry";
import { runWithWorkerRunLog, type WorkerRunRepository } from "./worker-run-repository";

export type QueueTaskHandler = (task: QueueTask, job: Job) => Promise<void>;

export interface JobExhaustionInput {
  task: QueueTask;
  jobId: string;
  error: Error;
}

export type JobExhaustionCallback = (input: JobExhaustionInput) => Promise<void>;

export interface CreateQueueWorkerInput {
  config: RedisRuntimeConfig;
  queueName: QueueName;
  workerRunRepository: WorkerRunRepository;
  handler: QueueTaskHandler;
  onJobExhausted?: JobExhaustionCallback;
  // 094 slice 1 (env WORKER_QUEUE_CONCURRENCY): the BullMQ per-worker concurrency. Undefined leaves the
  // BullMQ default of 1, preserving the historical single-job-at-a-time behavior.
  concurrency?: number;
}

// Creates a BullMQ worker that parses tasks and records worker_runs before handler execution.
export function createQueueWorker(input: CreateQueueWorkerInput): Worker {
  const connection = new IORedis(input.config.redisUrl, { maxRetriesPerRequest: null });

  const worker = new Worker(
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
      try {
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
      } catch (error) {
        throw wrapWorkerErrorForRetry(error);
      }
    },
    {
      connection,
      prefix: input.config.keyPrefix,
      ...(input.concurrency === undefined ? {} : { concurrency: input.concurrency })
    }
  );

  worker.on("failed", (job, error) => {
    void handleWorkerJobFailure({
      queueName: input.queueName,
      job,
      error,
      ...(input.onJobExhausted === undefined ? {} : { onJobExhausted: input.onJobExhausted })
    });
  });

  return worker;
}

export interface HandleWorkerJobFailureInput {
  queueName: QueueName;
  job: Job | undefined;
  error: Error;
  onJobExhausted?: JobExhaustionCallback;
}

// Invokes the exhaustion callback when a failed job has no retries left; never throws.
export async function handleWorkerJobFailure(input: HandleWorkerJobFailureInput): Promise<void> {
  const { job, error, onJobExhausted } = input;
  if (job === undefined || onJobExhausted === undefined) {
    return;
  }

  const configuredAttempts = job.opts.attempts ?? 1;
  const exhausted = error instanceof UnrecoverableError || job.attemptsMade >= configuredAttempts;
  if (!exhausted) {
    return;
  }

  try {
    const jobId = job.id;
    if (jobId === undefined) {
      return;
    }
    const task = queueTaskSchema.parse({
      queueName: input.queueName,
      jobName: job.name,
      payload: job.data
    });
    await onJobExhausted({ task, jobId, error });
  } catch (callbackError) {
    // The failed listener must never throw; exhaustion side effects are best-effort and idempotent.
    console.error("worker job exhaustion callback failed", callbackError);
  }
}

// UnrecoverableError that keeps the worker failure classification for redacted failure codes.
export class WorkerUnrecoverableError extends UnrecoverableError {
  readonly classification: WorkerFailureClassification;

  constructor(message: string, classification: WorkerFailureClassification) {
    super(message);
    this.name = "WorkerUnrecoverableError";
    this.classification = classification;
  }
}

// Converts final-classified worker errors into UnrecoverableError so BullMQ skips pointless retries.
export function wrapWorkerErrorForRetry(error: unknown): unknown {
  const classification = classifyWorkerError(error);
  if (classification === "final_validation" || classification === "final_invariant" || classification === "cancelled") {
    const message = error instanceof Error ? error.message : String(error);
    return new WorkerUnrecoverableError(message, classification);
  }

  return error;
}

// Maps an exhausted job error into a short redacted failure code safe for product read models.
export function exhaustionFailureCode(error: Error): string {
  const classification = error instanceof WorkerUnrecoverableError ? error.classification : classifyWorkerError(error);
  return `WORKER_${classification.toUpperCase()}`;
}
