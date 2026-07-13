// Focused tests for the ADR-022 object-store canary and typed readiness checks.
import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { ArtifactNotFoundError, type ArtifactReference, type ArtifactStore } from "@persona-memory/object-store";
import {
  TraceObjectStoreCanary,
  TraceReadinessService,
  traceCanaryFreshnessMs
} from "./trace-readiness";

test("trace canary performs put/get/byte-sha/delete/absence with the required 32-byte temporary object", async () => {
  const calls: string[] = [];
  const objects = new Map<string, Uint8Array>();
  const store = artifactStore({
    put: async (input) => {
      const body = Buffer.from(input.body);
      calls.push(`put:${input.key}:${body.byteLength}`);
      objects.set(input.key, body);
      return reference(input.key, body);
    },
    get: async (key) => {
      calls.push(`get:${key}`);
      const body = objects.get(key);
      if (body === undefined) {
        throw new ArtifactNotFoundError(key);
      }
      return { reference: reference(key, body), body };
    },
    delete: async (key) => {
      calls.push(`delete:${key}`);
      objects.delete(key);
    },
    stat: async (key) => {
      calls.push(`stat:${key}`);
      const body = objects.get(key);
      if (body === undefined) {
        throw new ArtifactNotFoundError(key);
      }
      return reference(key, body);
    }
  });
  const sleeps: number[] = [];
  const now = new Date("2026-07-12T00:00:00.000Z");
  const canary = new TraceObjectStoreCanary(store, {
    now: () => now,
    randomBytes: (size) => Buffer.alloc(size, 7),
    randomUuid: () => "fixed",
    sleep: async (ms) => {
      sleeps.push(ms);
    }
  });

  await canary.runOnce();

  expect(calls).toEqual([
    "put:system/trace-canary/fixed:32",
    "get:system/trace-canary/fixed",
    "delete:system/trace-canary/fixed",
    "stat:system/trace-canary/fixed"
  ]);
  expect(sleeps).toEqual([]);
  expect(canary.getState()).toEqual({ lastSucceededAt: now });
});

test("trace canary records cleanup_failed when delete fails and does not hide it behind the prior operation", async () => {
  const store = artifactStore({
    put: async (input) => reference(input.key, Buffer.from(input.body)),
    get: async (key) => ({ reference: reference(key, Buffer.alloc(32, 1)), body: Buffer.alloc(32, 1) }),
    delete: async () => {
      throw new Error("object store delete denied");
    },
    stat: async (key) => reference(key, Buffer.alloc(32, 1))
  });
  const now = new Date("2026-07-12T00:01:00.000Z");
  const canary = new TraceObjectStoreCanary(store, {
    now: () => now,
    randomBytes: (size) => Buffer.alloc(size, 1),
    randomUuid: () => "delete-failure"
  });

  await canary.runOnce();

  expect(canary.getState()).toEqual({ lastFailure: { code: "cleanup_failed", occurredAt: now } });
});

test("trace canary marks cleanup_failed only after all three post-delete absence checks", async () => {
  const sleeps: number[] = [];
  const store = artifactStore({
    put: async (input) => reference(input.key, Buffer.from(input.body)),
    get: async (key) => ({ reference: reference(key, Buffer.alloc(32, 2)), body: Buffer.alloc(32, 2) }),
    delete: async () => undefined,
    // Simulates an eventually consistent object store that still reports the deleted key for every retry.
    stat: async (key) => reference(key, Buffer.alloc(32, 2))
  });
  const canary = new TraceObjectStoreCanary(store, {
    randomBytes: (size) => Buffer.alloc(size, 2),
    randomUuid: () => "absence-failure",
    sleep: async (ms) => {
      sleeps.push(ms);
    }
  });

  await canary.runOnce();

  expect(sleeps).toEqual([250, 250]);
  expect(canary.getState().lastFailure?.code).toBe("cleanup_failed");
});

test("a newer delete failure overrides a still-fresh successful canary result", async () => {
  const times = [new Date("2026-07-12T00:00:00.000Z"), new Date("2026-07-12T00:00:01.000Z")];
  let run = 0;
  const objects = new Map<string, Uint8Array>();
  const store = artifactStore({
    put: async (input) => {
      const body = Buffer.from(input.body);
      objects.set(input.key, body);
      return reference(input.key, body);
    },
    get: async (key) => {
      const body = objects.get(key);
      if (body === undefined) {
        throw new ArtifactNotFoundError(key);
      }
      return { reference: reference(key, body), body };
    },
    delete: async (key) => {
      if (run === 1) {
        throw new Error("secret storage credential must not escape");
      }
      objects.delete(key);
    },
    stat: async (key) => {
      const body = objects.get(key);
      if (body === undefined) {
        throw new ArtifactNotFoundError(key);
      }
      return reference(key, body);
    }
  });
  const canary = new TraceObjectStoreCanary(store, {
    now: () => times[run]!,
    randomBytes: (size) => Buffer.alloc(size, 3),
    randomUuid: () => `run-${run}`
  });

  await canary.runOnce();
  run = 1;
  await canary.runOnce();

  expect(canary.getState()).toEqual({
    lastSucceededAt: times[0],
    lastFailure: { code: "cleanup_failed", occurredAt: times[1] }
  });
  const checks = await readinessChecks(canary, times[1]!);
  expect(checks).toContainEqual({
    name: "trace-object-store-canary",
    source: "trace-readiness",
    status: "not_ready",
    code: "cleanup_failed"
  });
  expect(JSON.stringify(checks)).not.toContain("secret storage credential");
});

test("a fully successful run after a failure clears it and restores fresh readiness", async () => {
  const times = [new Date("2026-07-12T00:00:00.000Z"), new Date("2026-07-12T00:00:01.000Z")];
  let run = 0;
  const objects = new Map<string, Uint8Array>();
  const store = artifactStore({
    put: async (input) => {
      if (run === 0) {
        throw new Error("first probe fails");
      }
      const body = Buffer.from(input.body);
      objects.set(input.key, body);
      return reference(input.key, body);
    },
    get: async (key) => {
      const body = objects.get(key);
      if (body === undefined) {
        throw new ArtifactNotFoundError(key);
      }
      return { reference: reference(key, body), body };
    },
    delete: async (key) => {
      objects.delete(key);
    },
    stat: async (key) => {
      const body = objects.get(key);
      if (body === undefined) {
        throw new ArtifactNotFoundError(key);
      }
      return reference(key, body);
    }
  });
  const canary = new TraceObjectStoreCanary(store, {
    now: () => times[run]!,
    randomBytes: (size) => Buffer.alloc(size, 4),
    randomUuid: () => `run-${run}`
  });

  await canary.runOnce();
  expect(canary.getState()).toEqual({ lastFailure: { code: "put_failed", occurredAt: times[0] } });
  run = 1;
  await canary.runOnce();

  expect(canary.getState()).toEqual({ lastSucceededAt: times[1] });
  const checks = await readinessChecks(canary, times[1]!);
  expect(checks).toContainEqual({
    name: "trace-object-store-canary",
    source: "trace-readiness",
    status: "ready"
  });
});

test("an equal-timestamp canary failure wins deterministically and fail-closed", async () => {
  const now = new Date("2026-07-12T00:00:00.000Z");
  const checks = await readinessChecks(
    {
      getState: () => ({
        lastSucceededAt: now,
        lastFailure: { code: "hash_mismatch" as const, occurredAt: now }
      })
    },
    now
  );

  expect(checks).toContainEqual({
    name: "trace-object-store-canary",
    source: "trace-readiness",
    status: "not_ready",
    code: "hash_mismatch"
  });
});

test.each(["put_failed", "get_failed", "hash_mismatch", "cleanup_failed"] as const)(
  "a first canary failure is immediately not_ready with stable code %s",
  async (code) => {
    const now = new Date("2026-07-12T00:00:00.000Z");
    const checks = await readinessChecks(
      { getState: () => ({ lastFailure: { code, occurredAt: now } }) },
      now
    );

    expect(checks).toContainEqual({
      name: "trace-object-store-canary",
      source: "trace-readiness",
      status: "not_ready",
      code
    });
  }
);

test("trace readiness reports database, Redis-derived writer heartbeats, and stale canary as typed checks", async () => {
  const now = new Date("2026-07-12T00:10:00.000Z");
  const query = vi.fn().mockResolvedValue({});
  const heartbeat = vi.fn().mockResolvedValue(true);
  const service = new TraceReadinessService({
    database: { query },
    workerHeartbeatRepository: { isWorkerQueueHealthy: heartbeat },
    canary: { getState: () => ({ lastSucceededAt: new Date(now.getTime() - traceCanaryFreshnessMs - 1) }) },
    now: () => now
  });

  const checks = await service.getChecks();

  expect(query).toHaveBeenCalledWith("SELECT 1");
  expect(heartbeat).toHaveBeenCalledTimes(2);
  expect(checks).toContainEqual({ name: "postgres", source: "runtime-dependency", status: "ready" });
  expect(checks).toContainEqual({ name: "redis", source: "runtime-dependency", status: "ready" });
  expect(checks).toContainEqual({ name: "trace-capture-writer", source: "trace-readiness", status: "ready" });
  expect(checks).toContainEqual({ name: "trace-projector-writer", source: "trace-readiness", status: "ready" });
  expect(checks).toContainEqual({
    name: "trace-object-store-canary",
    source: "trace-readiness",
    status: "not_ready",
    code: "canary_stale"
  });
});

function artifactStore(overrides: Pick<ArtifactStore, "put" | "get" | "delete" | "stat">): ArtifactStore {
  return {
    ...overrides,
    putIfAbsent: async (input) => ({ disposition: "created", reference: reference(input.key, Buffer.from(input.body)) }),
    uriForKey: (key) => `artifact://test/${key}`
  };
}

async function readinessChecks(
  canary: Pick<TraceObjectStoreCanary, "getState">,
  now: Date
) {
  const service = new TraceReadinessService({
    database: { query: vi.fn().mockResolvedValue({}) },
    workerHeartbeatRepository: { isWorkerQueueHealthy: vi.fn().mockResolvedValue(true) },
    canary,
    now: () => now
  });
  return service.getChecks();
}

function reference(key: string, body: Uint8Array): ArtifactReference {
  return {
    storageKey: key,
    storageUri: `artifact://test/${key}`,
    contentType: "application/octet-stream",
    byteLength: body.byteLength,
    sha256: createHash("sha256").update(body).digest("hex")
  };
}
