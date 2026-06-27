import { Worker, type RedisOptions } from "bullmq";

import { getQueueDefinition, jobQueueNames, type JobQueueName } from "@persona-agent/contracts";
import { createQueueJobProcessor, type QueueJobHandler } from "./job-wrapper.js";

export type QueueHandlerRegistry = Partial<Record<JobQueueName, QueueJobHandler>>;

export interface WorkerRuntimeRegistry {
  workers: Worker[];
  start(): void;
  snapshots(): Array<{ queueName: JobQueueName; registered: boolean; running: boolean }>;
  close(): Promise<void>;
}

export function createWorkerRuntimeRegistry(input: {
  connection: RedisOptions;
  handlers: QueueHandlerRegistry;
  queueNames?: JobQueueName[];
  prefix?: string;
}): WorkerRuntimeRegistry {
  const queueNames = input.queueNames ?? [...jobQueueNames];
  const workers = queueNames.flatMap((queueName) => {
    const handler = input.handlers[queueName];
    if (!handler) {
      return [];
    }
    const definition = getQueueDefinition(queueName);
    return [
      new Worker(queueName, createQueueJobProcessor(queueName, handler), {
        connection: input.connection,
        ...(input.prefix ? { prefix: input.prefix } : {}),
        concurrency: definition.concurrency
      })
    ];
  });

  return {
    workers,
	    start() {
	      for (const worker of workers) {
	        worker.resume();
	      }
	    },
    snapshots() {
      return queueNames.map((queueName) => {
        const worker = workers.find((entry) => entry.name === queueName);
        return { queueName, registered: Boolean(input.handlers[queueName]), running: Boolean(worker && !worker.closing) };
      });
    },
    async close() {
      await Promise.all(workers.map((worker) => worker.close()));
    }
  };
}
