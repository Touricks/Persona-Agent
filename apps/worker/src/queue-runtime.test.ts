// Integration tests for PersonaMemory v10 Redis/BullMQ outbox and worker runtime foundation.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  queueTaskSchema,
  type QueueTask
} from "@persona-memory/contracts/queue";
import { BullMqTaskClient } from "./bullmq-task-client";
import { loadRedisRuntimeConfig } from "./redis-config";
import { buildDeterministicJobId, buildQueueTaskIdempotencyKey } from "./queue-registry";
import { QueueOutboxRepository } from "./outbox-repository";
import { publishPendingOutbox } from "./outbox-publisher";
import { collectWorkerReadiness } from "./readiness";
import { WorkerRunRepository, runWithWorkerRunLog } from "./worker-run-repository";

const testRunId = randomUUID().replaceAll("-", "_");
const testSchema = `persona_worker_${testRunId}`;
const redisConfig = loadRedisRuntimeConfig(loadEnvLocalForTests(), { envName: `test_${testRunId}` });
const databaseUrl = loadEnvLocalForTests().DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const pool = new Pool({
  connectionString: databaseUrl,
  options: `-c search_path=${testSchema}`
});

// Loads root .env.local values for integration tests without printing them.
function loadEnvLocalForTests(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  const candidatePaths = [join(process.cwd(), ".env.local"), join(process.cwd(), "../../.env.local")];
  const envPath = candidatePaths.find((candidatePath) => existsSync(candidatePath));

  if (envPath === undefined) {
    return env;
  }

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }

    const [key, ...valueParts] = trimmed.split("=");
    if (key !== undefined && env[key] === undefined) {
      env[key] = valueParts.join("=").replace(/^['"]|['"]$/g, "");
    }
  }

  return env;
}

// Creates a representative queue task for deterministic Redis tests.
function profileBuildTask(profileBuildRunId = "run_test"): QueueTask {
  return {
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: "workspace_test",
      profileBuildRunId
    }
  };
}

// Resolves the Task 3 migration SQL from repo root or package-local test cwd.
function getMigrationPath(): string {
  const rootPath = join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
  if (existsSync(rootPath)) {
    return rootPath;
  }

  return join(process.cwd(), "../../packages/db/migrations/0000_persona_memory_v10.sql");
}

// Applies the current DB migration into an isolated Postgres schema for worker tests.
beforeAll(async () => {
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA ${testSchema}`);
    await client.query(`SET search_path TO ${testSchema}`);
    await client.query(readFileSync(getMigrationPath(), "utf8"));
    await client.query("CREATE TABLE worker_test_side_effects (job_id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())");
    await client.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [
      "workspace_test",
      "Worker Test Workspace"
    ]);
  } finally {
    client.release();
  }
});

// Cleans Redis queues and isolated Postgres schema after worker tests.
afterAll(async () => {
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();
  await client.close();
  await pool.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await pool.end();
});

test("queue contracts parse task payloads and reject invalid payloads", () => {
  expect(queueTaskSchema.parse(profileBuildTask()).jobName).toBe("start_profile_build");
  expect(() =>
    queueTaskSchema.parse({
      queueName: "profile-build",
      jobName: "start_profile_build",
      payload: { workspaceId: "workspace_test" }
    })
  ).toThrow();
});

test("typed task client enqueues deterministic BullMQ jobs", async () => {
  const task = profileBuildTask("run_deterministic");
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();

  try {
    const first = await client.enqueue(task);
    const second = await client.enqueue(task);

    expect(first.jobId).toBe(second.jobId);
    expect(first.jobId).toBe(buildDeterministicJobId(task));
    expect(buildQueueTaskIdempotencyKey(task)).toBe("profile-build:run_deterministic");

    const depth = await client.getQueueDepth("profile-build");
    expect(depth.waiting + depth.delayed + depth.active).toBe(1);
  } finally {
    await client.close();
  }
});

test("outbox publisher replays pending rows and does not duplicate sent jobs", async () => {
  const task = profileBuildTask("run_outbox");
  const repository = new QueueOutboxRepository(pool);
  const client = new BullMqTaskClient(redisConfig);
  await client.obliterateAllQueues();

  try {
    const outboxId = `outbox_${randomUUID()}`;
    await repository.insertPendingForTest({
      id: outboxId,
      workspaceId: "workspace_test",
      task,
      jobId: buildDeterministicJobId(task)
    });

    const first = await publishPendingOutbox({ repository, taskClient: client, batchSize: 5 });
    const second = await publishPendingOutbox({ repository, taskClient: client, batchSize: 5 });
    const row = await repository.getById(outboxId);
    const depth = await client.getQueueDepth("profile-build");

    expect(first.published).toBe(1);
    expect(second.published).toBe(0);
    expect(row?.status).toBe("sent");
    expect(row?.attemptCount).toBe(1);
    expect(depth.waiting + depth.delayed + depth.active).toBe(1);
  } finally {
    await client.close();
  }
});

test("worker run wrapper records attempts and skips duplicate execution", async () => {
  const repository = new WorkerRunRepository(pool);
  const jobId = `job_${createHash("sha256").update(randomUUID()).digest("hex")}`;

  const first = await runWithWorkerRunLog(
    repository,
    {
      workspaceId: "workspace_test",
      queueName: "profile-build",
      jobId,
      workerName: "profile-build-worker",
      attemptNumber: 1
    },
    async () => {
      await pool.query("INSERT INTO worker_test_side_effects (job_id) VALUES ($1)", [jobId]);
    }
  );
  const second = await runWithWorkerRunLog(
    repository,
    {
      workspaceId: "workspace_test",
      queueName: "profile-build",
      jobId,
      workerName: "profile-build-worker",
      attemptNumber: 1
    },
    async () => {
      await pool.query("INSERT INTO worker_test_side_effects (job_id) VALUES ($1)", [`${jobId}_duplicate`]);
    }
  );
  const sideEffects = await pool.query<{ count: string }>("SELECT count(*) FROM worker_test_side_effects WHERE job_id LIKE $1", [
    `${jobId}%`
  ]);
  const runs = await repository.listByJobId(jobId);

  expect(first.status).toBe("executed");
  expect(second.status).toBe("duplicate_skipped");
  expect(sideEffects.rows[0]?.count).toBe("1");
  expect(runs).toHaveLength(1);
  expect(runs[0]?.status).toBe("succeeded");
});

test("readiness helper reports Redis ping and queue depth", async () => {
  const client = new BullMqTaskClient(redisConfig);
  try {
    const readiness = await collectWorkerReadiness(client);
    expect(readiness.redisPing).toBe("PONG");
    expect(readiness.queues.some((queue) => queue.queueName === "profile-build")).toBe(true);
  } finally {
    await client.close();
  }
});
