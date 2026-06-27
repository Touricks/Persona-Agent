import { QueueEvents, type RedisOptions } from "bullmq";

import { jobQueueNames, type JobQueueName } from "@persona-agent/contracts";

export interface QueueEventsRuntime {
  events: QueueEvents[];
  snapshots(): Array<{ queueName: JobQueueName; running: boolean }>;
  close(): Promise<void>;
}

export function createQueueEventsRuntime(input: {
  connection: RedisOptions;
  queueNames?: JobQueueName[];
  prefix?: string;
}): QueueEventsRuntime {
  const queueNames = input.queueNames ?? [...jobQueueNames];
  const events = queueNames.map(
    (queueName) => new QueueEvents(queueName, { connection: input.connection, ...(input.prefix ? { prefix: input.prefix } : {}) })
  );

  return {
    events,
    snapshots() {
      return queueNames.map((queueName) => ({
        queueName,
        running: events.some((eventRuntime) => eventRuntime.name === queueName && !eventRuntime.closing)
      }));
    },
    async close() {
      await Promise.all(events.map((eventRuntime) => eventRuntime.close()));
    }
  };
}
