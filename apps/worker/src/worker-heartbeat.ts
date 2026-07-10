// Worker heartbeat loop (task 086 D7): the DB-only worker liveness signal that the API
// POST /profile-builds health gate reads. Each tick first pings Redis and only upserts the heartbeat
// row when the ping succeeds — the heartbeat therefore means "this worker process AND its Redis
// connection are healthy". A ping failure is logged and skips the tick, so the row goes stale and the
// API gate flips to unhealthy without this loop throwing. Ids/queues/thresholds are caller-injected.
import { hostname } from "node:os";
import type { WorkerHeartbeatRepository } from "@persona-memory/db";
import { redactWorkerError } from "./errors";

export interface WorkerHeartbeatTaskClient {
  pingRedis(): Promise<string>;
}

export interface StartWorkerHeartbeatInput {
  repository: WorkerHeartbeatRepository;
  taskClient: WorkerHeartbeatTaskClient;
  workerId: string;
  workerName: string;
  queues: readonly string[];
  intervalMs: number;
}

export interface WorkerHeartbeatHandle {
  stop(): Promise<void>;
}

// Builds the per-instance heartbeat id ({hostname}:{pid}) that keys the worker_heartbeats row.
export function buildWorkerHeartbeatId(): string {
  return `${hostname()}:${process.pid}`;
}

// Starts the periodic worker heartbeat loop. Writes one heartbeat synchronously before resolving so the
// dev-worker ready log only prints once the first liveness row has landed. Returns a stop() handle that
// clears the interval and best-effort deletes the row (graceful shutdown flips liveness immediately).
export async function startWorkerHeartbeat(input: StartWorkerHeartbeatInput): Promise<WorkerHeartbeatHandle> {
  const writeHeartbeat = async (): Promise<void> => {
    try {
      await input.taskClient.pingRedis();
    } catch (error) {
      console.log(
        JSON.stringify({ event: "worker_heartbeat_ping_skipped", workerId: input.workerId, reason: redactWorkerError(error) })
      );
      return;
    }

    try {
      await input.repository.upsertWorkerHeartbeat({
        id: input.workerId,
        workerName: input.workerName,
        queues: input.queues
      });
    } catch (error) {
      console.log(
        JSON.stringify({ event: "worker_heartbeat_upsert_failed", workerId: input.workerId, reason: redactWorkerError(error) })
      );
    }
  };

  // First heartbeat lands before the caller advertises readiness.
  await writeHeartbeat();

  let writing = false;
  const interval = setInterval(() => {
    if (writing) {
      return;
    }

    writing = true;
    void writeHeartbeat().finally(() => {
      writing = false;
    });
  }, input.intervalMs);
  // The heartbeat loop must not keep the process alive on its own during shutdown.
  interval.unref();

  return {
    async stop(): Promise<void> {
      clearInterval(interval);
      try {
        await input.repository.deleteWorkerHeartbeat(input.workerId);
      } catch (error) {
        console.log(
          JSON.stringify({ event: "worker_heartbeat_delete_failed", workerId: input.workerId, reason: redactWorkerError(error) })
        );
      }
    }
  };
}
