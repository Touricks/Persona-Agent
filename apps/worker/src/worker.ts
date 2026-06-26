import type { PersonaQueueName } from "./queues.js";
import { listRegisteredQueues } from "./queues.js";

export type WorkerJobHandler = (payload: unknown) => Promise<void>;
export type WorkerJobHandlers = Partial<Record<PersonaQueueName, WorkerJobHandler>>;

export function createWorkerDispatcher(handlers: WorkerJobHandlers = {}) {
  return {
    queues: listRegisteredQueues(),
    async dispatch(queueName: PersonaQueueName, payload: unknown): Promise<void> {
      const handler = handlers[queueName];
      if (!handler) {
        throw new Error(`No v8 Phase 0 worker handler registered for ${queueName}`);
      }
      await handler(payload);
    }
  };
}

export function startWorker(): void {
  const queues = listRegisteredQueues().join(", ");
  console.log(`Persona Agent v8 Phase 0 worker ready. Registered queues: ${queues}`);
}
