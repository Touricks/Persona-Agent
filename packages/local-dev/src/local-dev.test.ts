// Unit tests for PersonaMemory local runtime command helpers.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  assertLocalResetTargets,
  assertNoUnmanagedPortConflict,
  ensureEnvLocal,
  parseWorkerReadinessOutput,
  pruneStaleServices,
  redactSecretText,
  requireResetConfirmation
} from "./local-dev";

// Creates a temporary directory for one local-dev unit test.
function withTempDir(assertion: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "persona-local-dev-"));
  try {
    assertion(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("copies .env.example to .env.local only once", () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, ".env.example"), "DATABASE_URL=postgres://local\n");

    expect(ensureEnvLocal(dir)).toBe("created");
    expect(readFileSync(join(dir, ".env.local"), "utf8")).toBe("DATABASE_URL=postgres://local\n");

    writeFileSync(join(dir, ".env.local"), "DATABASE_URL=postgres://custom\n");
    expect(ensureEnvLocal(dir)).toBe("existing");
    expect(readFileSync(join(dir, ".env.local"), "utf8")).toBe("DATABASE_URL=postgres://custom\n");
  });
});

test("redacts secret-bearing text", () => {
  const redacted = redactSecretText(
    "DATABASE_URL=postgres://user:pass@localhost:5433/db REDIS_URL=redis://:secret@localhost:6380 TEXT_API_KEY=secret Authorization: Bearer abc.def"
  );

  expect(redacted).toContain("DATABASE_URL=[redacted]");
  expect(redacted).toContain("REDIS_URL=[redacted]");
  expect(redacted).toContain("TEXT_API_KEY=[redacted]");
  expect(redacted).toContain("Bearer [redacted]");
});

test("parses worker readiness after pnpm banner output", () => {
  const readiness = parseWorkerReadinessOutput(`
> @persona-memory/worker@0.0.0 ready /repo/apps/worker
> tsx src/readiness-cli.ts -- --json

{
  "redisPing": "PONG",
  "queues": [
    {
      "queueName": "profile-build",
      "waiting": 0,
      "active": 0,
      "delayed": 0,
      "failed": 0,
      "completed": 1
    }
  ]
}
`);

  expect(readiness.redisPing).toBe("PONG");
  expect(readiness.queues[0]?.queueName).toBe("profile-build");
});

test("requires --yes before destructive reset", () => {
  expect(() => requireResetConfirmation([])).toThrow("Refusing destructive reset");
  expect(() => requireResetConfirmation(["--yes"])).not.toThrow();
});

test("accepts only local reset targets", () => {
  expect(() =>
    assertLocalResetTargets({
      DATABASE_URL: "postgres://persona_memory:persona_memory@localhost:5433/persona_memory",
      REDIS_URL: "redis://127.0.0.1:6380",
      S3_ENDPOINT: "http://localhost:9000"
    })
  ).not.toThrow();

  expect(() =>
    assertLocalResetTargets({
      DATABASE_URL: "postgres://persona_memory:persona_memory@db.example.com:5432/persona_memory",
      REDIS_URL: "redis://localhost:6380",
      S3_ENDPOINT: "http://localhost:9000"
    })
  ).toThrow("DATABASE_URL must target local Compose port");
});

test("prunes stale service state", () => {
  const state = {
    services: {
      api: {
        name: "api" as const,
        pid: 1,
        cwd: "/repo",
        command: ["pnpm", "api"],
        logPath: "/repo/runtime/dev-logs/api.log",
        startedAt: "2026-06-30T00:00:00.000Z",
        port: 8787
      },
      worker: {
        name: "worker" as const,
        pid: 2,
        cwd: "/repo",
        command: ["pnpm", "worker"],
        logPath: "/repo/runtime/dev-logs/worker.log",
        startedAt: "2026-06-30T00:00:00.000Z"
      }
    }
  };

  expect(pruneStaleServices(state, (pid) => pid === 2).services.api).toBeUndefined();
  expect(pruneStaleServices(state, (pid) => pid === 2).services.worker?.pid).toBe(2);
});

test("rejects unmanaged port conflicts", () => {
  expect(() =>
    assertNoUnmanagedPortConflict({
      cwd: "/repo",
      port: 3000,
      portPid: 99,
      service: undefined,
      isAlive: () => false
    })
  ).toThrow("Port 3000 is already in use");

  expect(() =>
    assertNoUnmanagedPortConflict({
      cwd: "/repo",
      port: 3000,
      portPid: 99,
      service: {
        name: "web",
        pid: 10,
        cwd: "/repo",
        command: ["pnpm", "web"],
        logPath: "/repo/runtime/dev-logs/web.log",
        startedAt: "2026-06-30T00:00:00.000Z",
        port: 3000
      },
      isAlive: (pid) => pid === 10
    })
  ).not.toThrow();
});
