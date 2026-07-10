// Postgres-backed worker heartbeat repository for the task 086 DB-only worker liveness signal.
// The worker upserts one row per instance ({hostname}:{pid}) after a successful Redis ping; the API
// POST /profile-builds health gate reads freshness. Thresholds are always injected by the caller — this
// package never reads env.
import type { Pool } from "pg";

export interface UpsertWorkerHeartbeatInput {
  id: string;
  workerName: string;
  queues: readonly string[];
}

export interface IsWorkerQueueHealthyInput {
  queueName: string;
  freshnessMs: number;
}

export class WorkerHeartbeatRepository {
  private readonly pool: Pool;

  // Creates a worker heartbeat repository over a Postgres pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Upserts the calling worker instance's heartbeat, refreshing last_seen_at, queues, and worker_name.
  async upsertWorkerHeartbeat(input: UpsertWorkerHeartbeatInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO worker_heartbeats (id, worker_name, queues, last_seen_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (id) DO UPDATE
         SET worker_name = EXCLUDED.worker_name,
             queues = EXCLUDED.queues,
             last_seen_at = now()`,
      [input.id, input.workerName, JSON.stringify([...input.queues])]
    );
  }

  // Deletes a worker instance's heartbeat row (graceful shutdown flips the liveness signal immediately).
  async deleteWorkerHeartbeat(id: string): Promise<void> {
    await this.pool.query("DELETE FROM worker_heartbeats WHERE id = $1", [id]);
  }

  // Reports whether any fresh heartbeat (last_seen_at within freshnessMs) covers the requested queue.
  async isWorkerQueueHealthy(input: IsWorkerQueueHealthyInput): Promise<boolean> {
    const result = await this.pool.query<{ healthy: boolean }>(
      `SELECT EXISTS (
         SELECT 1
           FROM worker_heartbeats
          WHERE last_seen_at >= now() - ($2::double precision * interval '1 millisecond')
            AND queues ? $1
       ) AS healthy`,
      [input.queueName, input.freshnessMs]
    );
    return result.rows[0]?.healthy === true;
  }
}
