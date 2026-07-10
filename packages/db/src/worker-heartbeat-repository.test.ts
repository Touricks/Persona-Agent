// Worker heartbeat repository tests for the task 086 DB-only worker liveness freshness gate.
// Time-dependent assertions rewrite the stored last_seen_at with SQL rather than mocking the clock.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { WorkerHeartbeatRepository } from "./worker-heartbeat-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_worker_heartbeat_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new WorkerHeartbeatRepository(pool);

const freshnessMs = 45_000;
const profileBuildQueue = "profile-build";

// Opens an isolated schema on the real local Postgres service and applies the 0000 bootstrap.
beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
});

// Closes the pool and removes the isolated schema.
afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
});

// Clears heartbeat rows so each case starts from an empty table.
beforeEach(async () => {
  await pool.query("DELETE FROM worker_heartbeats");
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

test("reports a freshly upserted profile-build worker as healthy", async () => {
  await repository.upsertWorkerHeartbeat({
    id: "worker-a",
    workerName: "profile-build-worker",
    queues: [profileBuildQueue]
  });

  await expect(repository.isWorkerQueueHealthy({ queueName: profileBuildQueue, freshnessMs })).resolves.toBe(true);
});

test("reports a stale heartbeat as unhealthy after rewriting last_seen_at into the past", async () => {
  await repository.upsertWorkerHeartbeat({
    id: "worker-a",
    workerName: "profile-build-worker",
    queues: [profileBuildQueue]
  });
  await pool.query("UPDATE worker_heartbeats SET last_seen_at = now() - interval '2 minutes' WHERE id = $1", ["worker-a"]);

  await expect(repository.isWorkerQueueHealthy({ queueName: profileBuildQueue, freshnessMs })).resolves.toBe(false);
});

test("reports unhealthy when the fresh heartbeat does not cover the requested queue", async () => {
  await repository.upsertWorkerHeartbeat({
    id: "worker-a",
    workerName: "chat-response-worker",
    queues: ["chat-response"]
  });

  await expect(repository.isWorkerQueueHealthy({ queueName: profileBuildQueue, freshnessMs })).resolves.toBe(false);
});

test("upsert refreshes an existing row's last_seen_at and queues in place", async () => {
  await repository.upsertWorkerHeartbeat({
    id: "worker-a",
    workerName: "profile-build-worker",
    queues: ["chat-response"]
  });
  await pool.query("UPDATE worker_heartbeats SET last_seen_at = now() - interval '2 minutes' WHERE id = $1", ["worker-a"]);
  await repository.upsertWorkerHeartbeat({
    id: "worker-a",
    workerName: "profile-build-worker",
    queues: [profileBuildQueue]
  });

  const rowCount = await pool.query<{ count: string }>("SELECT count(*)::text AS count FROM worker_heartbeats");
  expect(rowCount.rows[0]?.count).toBe("1");
  await expect(repository.isWorkerQueueHealthy({ queueName: profileBuildQueue, freshnessMs })).resolves.toBe(true);
});

test("reports unhealthy after the heartbeat row is deleted", async () => {
  await repository.upsertWorkerHeartbeat({
    id: "worker-a",
    workerName: "profile-build-worker",
    queues: [profileBuildQueue]
  });
  await repository.deleteWorkerHeartbeat("worker-a");

  await expect(repository.isWorkerQueueHealthy({ queueName: profileBuildQueue, freshnessMs })).resolves.toBe(false);
});

test("reports unhealthy when no heartbeat rows exist", async () => {
  await expect(repository.isWorkerQueueHealthy({ queueName: profileBuildQueue, freshnessMs })).resolves.toBe(false);
});
