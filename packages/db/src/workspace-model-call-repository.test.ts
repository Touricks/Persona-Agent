// ADR-022 repository tests on an isolated local Postgres schema. They prove the capture transaction is
// idempotent/collision-safe, bounded, lease-claimable, retention-ordered, and independent of legacy rows.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { WorkspaceModelCallMetadata, WorkspaceModelCallRecord } from "@persona-memory/contracts";
import {
  computeWorkspaceModelCallRecordIntegrity,
  materializeCompleteRecordIntegrity,
  WorkspaceModelCallIdCollisionError,
  WorkspaceModelCallRepository,
  workspaceModelCallCompleteRecordLimitBytes,
  workspaceModelCallRetentionMs
} from "./workspace-model-call-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_workspace_model_call_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new WorkspaceModelCallRepository(pool);
const workspaceId = "workspace_model_observability";
const otherWorkspaceId = "workspace_model_observability_other";

beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
});

afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
});

beforeEach(async () => {
  await pool.query("DELETE FROM workspaces");
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2), ($3, $4)", [
    workspaceId,
    "Model observability",
    otherWorkspaceId,
    "Other model observability"
  ]);
});

function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  return existsSync(packageRootPath) ? packageRootPath : join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

function captureInput(overrides: { id?: string; startedAt?: string; structuredInput?: unknown } = {}) {
  const id = overrides.id ?? `wmc_${randomUUID()}`;
  const startedAt = overrides.startedAt ?? "2026-07-12T10:00:00.000Z";
  const metadata: WorkspaceModelCallMetadata = {
    modelCallId: id,
    workspaceId,
    origin: { kind: "profile_build.extraction", profileBuildRunId: "run_1", section: "identity", attempt: 1 },
    provider: "ark",
    modelRef: "endpoint_model",
    endpointPath: "/api/v3/responses",
    providerSurfaceId: "profile.extract.section_signals.emit.v1",
    promptTemplateId: "profile.extract.section_signals.emit",
    promptVersion: "v1",
    contentHash: "sha256:prompt",
    experimentArm: "baseline",
    promptContractId: "profile.extract.contract.v1",
    supplyLayoutId: "profile.extract.supply.v1",
    responseSchemaId: "schema.profile.extract.v1",
    policyVersion: "policy.v1",
    startedAt,
    completedAt: "2026-07-12T10:00:00.042Z",
    durationMs: 42,
    status: "succeeded",
    httpStatus: 200,
    providerStatus: "completed",
    providerResponseId: "resp_1",
    tokenUsage: { inputTokens: 11, outputTokens: 7, totalTokens: 18 },
    parameters: { reasoningEffort: "medium", maxOutputTokens: 256 },
    captureState: "payload_pending"
  };
  const logicalRecord: WorkspaceModelCallRecord = {
    schemaVersion: "workspace-model-call-record.v1",
    modelCallId: id,
    workspaceId,
    origin: metadata.origin,
    provider: metadata.provider,
    modelRef: metadata.modelRef,
    endpointPath: metadata.endpointPath,
    providerSurfaceId: metadata.providerSurfaceId,
    promptTemplateId: metadata.promptTemplateId,
    promptVersion: metadata.promptVersion,
    contentHash: metadata.contentHash,
    experimentArm: metadata.experimentArm,
    promptContractId: metadata.promptContractId,
    supplyLayoutId: metadata.supplyLayoutId,
    responseSchemaId: metadata.responseSchemaId,
    policyVersion: metadata.policyVersion,
    startedAt: metadata.startedAt,
    completedAt: metadata.completedAt,
    durationMs: metadata.durationMs,
    status: metadata.status,
    httpStatus: metadata.httpStatus,
    providerStatus: metadata.providerStatus,
    providerResponseId: metadata.providerResponseId,
    tokenUsage: metadata.tokenUsage,
    parameters: metadata.parameters,
    capture: {
      state: "complete",
      completeRecordSha256: "pending-db-sha256",
      redactionVersion: "model-call-redaction.v1",
      recoveryCopy: { state: "pending" }
    },
    input: {
      instructions: "Extract the profile facts.",
      messagesOrStructuredInput: overrides.structuredInput ?? { message: "hello" },
      parameters: metadata.parameters
    },
    output: { response: { answer: "ok" } },
    providerResult: { responseId: "resp_1", finishReason: "completed", httpStatus: 200 }
  };
  return { metadata, logicalRecord };
}

test("reconstructs the capture-time full record hash from canonical recovery state", () => {
  const source = captureInput({ id: "wmc_integrity_helper" }).logicalRecord;
  const materialized = materializeCompleteRecordIntegrity(source);
  const captureIntegrity = computeWorkspaceModelCallRecordIntegrity(materialized);
  const canonical: WorkspaceModelCallRecord = {
    ...materialized,
    capture: {
      ...materialized.capture,
      recoveryCopy: { state: "ready", sha256: "a".repeat(64) }
    }
  };
  const canonicalIntegrity = computeWorkspaceModelCallRecordIntegrity(canonical);

  expect(materialized.capture.completeRecordSha256).toBe(captureIntegrity.embeddedPreimageSha256);
  expect(canonicalIntegrity.embeddedPreimageSha256).toBe(captureIntegrity.embeddedPreimageSha256);
  expect(canonicalIntegrity.logicalRecordSha256).toBe(captureIntegrity.logicalRecordSha256);
  expect(canonicalIntegrity.materializedRecord.capture.recoveryCopy).toEqual({ state: "pending" });
});

test("captures metadata, full logical record, and desired epoch atomically; same id/content is idempotent", async () => {
  const input = captureInput({ id: "wmc_idempotent" });
  const first = await repository.capture(input);
  const second = await repository.capture(input);

  expect(first).toMatchObject({ disposition: "created", desiredEpoch: 1, completeRecordRetained: true });
  expect(second).toMatchObject({ disposition: "idempotent", desiredEpoch: 1, completeRecordRetained: true });
  await expect(pool.query("SELECT count(*)::int AS count FROM workspace_model_call_events")).resolves.toMatchObject({ rows: [{ count: 1 }] });
  await expect(pool.query("SELECT count(*)::int AS count FROM workspace_model_call_capture_outbox")).resolves.toMatchObject({ rows: [{ count: 1 }] });
  await expect(pool.query("SELECT desired_epoch FROM workspace_model_call_projection_jobs")).resolves.toMatchObject({ rows: [{ desired_epoch: 1 }] });
  const outbox = await pool.query<{ logical_record: WorkspaceModelCallRecord; logical_record_sha256: string }>(
    "SELECT logical_record, logical_record_sha256 FROM workspace_model_call_capture_outbox WHERE model_call_id = $1",
    ["wmc_idempotent"]
  );
  const serialized = stableJson(outbox.rows[0]?.logical_record);
  expect(outbox.rows[0]?.logical_record.capture.completeRecordSha256).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect(outbox.rows[0]?.logical_record.capture.completeRecordSha256).not.toBe("pending-db-sha256");
  expect(outbox.rows[0]?.logical_record_sha256).toBe(createHash("sha256").update(serialized, "utf8").digest("hex"));
});

test("keeps a desired epoch's persisted snapshot cutoff across an idempotent capture, then renews it for a new epoch", async () => {
  const input = captureInput({ id: "wmc_epoch_snapshot" });
  await repository.capture(input);
  const fixedSnapshotAt = "2026-07-01T00:00:00.000Z";
  await pool.query(
    "UPDATE workspace_model_call_projection_jobs SET desired_epoch_snapshot_at = $2 WHERE workspace_id = $1",
    [workspaceId, fixedSnapshotAt]
  );

  await repository.capture(input);
  const idempotentSnapshot = await pool.query<{ desired_epoch: number; desired_epoch_snapshot_at: Date }>(
    "SELECT desired_epoch, desired_epoch_snapshot_at FROM workspace_model_call_projection_jobs WHERE workspace_id = $1",
    [workspaceId]
  );
  expect(idempotentSnapshot.rows[0]).toMatchObject({ desired_epoch: 1 });
  expect(idempotentSnapshot.rows[0]?.desired_epoch_snapshot_at.toISOString()).toBe(fixedSnapshotAt);

  const recovery = await repository.claimRecoveryCopies("epoch_snapshot_copy_worker", 1);
  await repository.markRecoveryCopyReady({
    modelCallId: input.metadata.modelCallId,
    workerId: "epoch_snapshot_copy_worker",
    recoveryCopyKey: "workspace_model_observability/trace/model-calls/wmc_epoch_snapshot.json",
    sha256: "a".repeat(64)
  });
  const claimed = await repository.claimProjectionJobs("epoch_snapshot_projector", 1);

  expect(recovery).toHaveLength(1);
  expect(claimed).toHaveLength(1);
  expect(claimed[0]?.targetEpoch).toBe(2);
  expect(claimed[0]?.snapshotAt.getTime()).toBeGreaterThan(new Date(fixedSnapshotAt).getTime());
});

test("rejects a different logical record under the same model-call id", async () => {
  await repository.capture(captureInput({ id: "wmc_collision" }));
  await expect(repository.capture(captureInput({ id: "wmc_collision", structuredInput: { message: "different" } }))).rejects.toBeInstanceOf(
    WorkspaceModelCallIdCollisionError
  );
});

test("records an explicit 2 MiB capture failure without clipping or retaining an outbox body", async () => {
  const oversized = "x".repeat(workspaceModelCallCompleteRecordLimitBytes + 1);
  const result = await repository.capture(captureInput({ id: "wmc_oversized", structuredInput: oversized }));

  expect(result.completeRecordRetained).toBe(false);
  expect(result.recordBytes).toBeGreaterThan(workspaceModelCallCompleteRecordLimitBytes);
  const event = await pool.query<{ capture_state: string; capture_failure: { code: string; noCompleteRecordRetained: boolean } }>(
    "SELECT capture_state, capture_failure FROM workspace_model_call_events WHERE id = $1",
    ["wmc_oversized"]
  );
  expect(event.rows[0]).toMatchObject({
    capture_state: "capture_size_limit_exceeded",
    capture_failure: { code: "capture_size_limit_exceeded", noCompleteRecordRetained: true }
  });
  await expect(pool.query("SELECT * FROM workspace_model_call_capture_outbox WHERE model_call_id = $1", ["wmc_oversized"])).resolves.toMatchObject({ rowCount: 0 });
});

test("claims recovery work with a lease and lists retained records by startedAt then id", async () => {
  await repository.capture(captureInput({ id: "wmc_later", startedAt: "2026-07-12T10:00:01.000Z" }));
  await repository.capture(captureInput({ id: "wmc_earlier", startedAt: "2026-07-12T10:00:00.000Z" }));
  const claimed = await repository.claimRecoveryCopies("worker_test", 100);
  const retained = await repository.listRetainedCompleteRecords(workspaceId, new Date("2026-07-12T12:00:00.000Z"));

  expect(claimed).toHaveLength(2);
  expect(retained.map((record) => record.modelCallId)).toEqual(["wmc_earlier", "wmc_later"]);
  await pool.query("UPDATE workspace_model_call_capture_outbox SET lease_expires_at = now() - interval '1 second'");
  await expect(repository.claimRecoveryCopies("worker_retry", 100)).resolves.toHaveLength(2);
});

test("keeps the retention query and expired query disjoint by startedAt", async () => {
  await repository.capture(captureInput({ id: "wmc_old", startedAt: "2026-06-20T00:00:00.000Z" }));
  await repository.capture(captureInput({ id: "wmc_current", startedAt: "2026-07-12T00:00:00.000Z" }));
  const now = new Date("2026-07-12T12:00:00.000Z");

  await expect(repository.listRetainedCompleteRecords(workspaceId, now)).resolves.toMatchObject([{ modelCallId: "wmc_current" }]);
  await expect(repository.listExpiredCompleteRecords(workspaceId, now)).resolves.toMatchObject([{ modelCallId: "wmc_old" }]);
});

test("quiet-workspace retention scheduling atomically creates one fresh fixed-cutoff epoch", async () => {
  const input = captureInput({ id: "wmc_quiet_retention", startedAt: "2026-07-12T10:00:00.000Z" });
  await repository.capture(input);
  const initial = await repository.claimProjectionJobs("initial_projector", 1);

  expect(initial).toHaveLength(1);
  await repository.markProjectionSucceeded({
    workspaceId,
    workerId: "initial_projector",
    targetEpoch: initial[0]!.targetEpoch,
    canonicalSha256: "a".repeat(64),
    canonicalBytes: 100,
    availabilityState: "current",
    availabilityDetail: { snapshotState: "current" }
  });

  const retentionSnapshotAt = new Date(new Date(input.metadata.startedAt).getTime() + workspaceModelCallRetentionMs + 1);
  const scheduled = (await Promise.all([
    repository.scheduleDueRetentionProjectionJobs(retentionSnapshotAt, 10),
    repository.scheduleDueRetentionProjectionJobs(retentionSnapshotAt, 10)
  ])).flat();
  const repeated = await repository.scheduleDueRetentionProjectionJobs(retentionSnapshotAt, 10);

  expect(scheduled).toHaveLength(1);
  expect(scheduled[0]).toMatchObject({
    workspaceId,
    targetEpoch: initial[0]!.targetEpoch + 1,
    snapshotAt: retentionSnapshotAt,
    attemptCount: 0
  });
  expect(repeated).toEqual([]);
  await expect(repository.claimProjectionJobs("retention_projector", 1)).resolves.toMatchObject([{
    workspaceId,
    targetEpoch: initial[0]!.targetEpoch + 1,
    snapshotAt: retentionSnapshotAt,
    attemptCount: 1
  }]);
  await expect(pool.query(
    "SELECT recovery_copy_state FROM workspace_model_call_capture_outbox WHERE model_call_id = $1",
    [input.metadata.modelCallId]
  )).resolves.toMatchObject({ rows: [{ recovery_copy_state: "pending" }] });
});

test("persists the canonical snapshot capacity warning state and its fixed threshold detail", async () => {
  const input = captureInput({ id: "wmc_capacity_warning" });
  await repository.capture(input);
  const claimed = await repository.claimProjectionJobs("capacity_warning_projector", 1);

  await repository.markProjectionSucceeded({
    workspaceId,
    workerId: "capacity_warning_projector",
    targetEpoch: claimed[0]!.targetEpoch,
    canonicalSha256: "b".repeat(64),
    canonicalBytes: 52 * 1024 * 1024,
    availabilityState: "warning",
    availabilityDetail: {
      code: "trace_snapshot_capacity_warning",
      candidateBytes: 52 * 1024 * 1024,
      warningBytes: 48 * 1024 * 1024,
      limitBytes: 64 * 1024 * 1024,
      retainedCount: 1,
      retention: { reason: null, unavailableCount: 0 }
    }
  });

  await expect(repository.getProjectionReadState(workspaceId)).resolves.toMatchObject({
    availabilityState: "warning",
    availabilityDetail: {
      code: "trace_snapshot_capacity_warning",
      warningBytes: 48 * 1024 * 1024,
      limitBytes: 64 * 1024 * 1024,
      retention: { reason: null, unavailableCount: 0 }
    }
  });
});

test("filters metadata before cursor pagination and keeps its retention accumulator body-free after cleanup", async () => {
  await repository.capture(captureInput({ id: "wmc_filter_failed", startedAt: "2026-07-12T10:00:03.000Z" }));
  await repository.capture(captureInput({ id: "wmc_filter_surface", startedAt: "2026-07-12T10:00:02.000Z" }));
  await repository.capture(captureInput({ id: "wmc_filter_success", startedAt: "2026-07-12T10:00:01.000Z" }));
  await repository.capture(captureInput({ id: "wmc_filter_expired", startedAt: "2026-06-01T10:00:00.000Z" }));
  await pool.query(
    `UPDATE workspace_model_call_events
        SET status = CASE id WHEN 'wmc_filter_failed' THEN 'failed' ELSE status END,
            model_ref = CASE id WHEN 'wmc_filter_surface' THEN 'endpoint_other' ELSE model_ref END,
            provider_surface_id = CASE id WHEN 'wmc_filter_surface' THEN 'persona.other.v1' ELSE provider_surface_id END`
  );

  const failed = await repository.listWorkspaceModelCallMetadata({ workspaceId, limit: 10, status: "failed" });
  const surface = await repository.listWorkspaceModelCallMetadata({ workspaceId, limit: 10, modelRef: "endpoint_other", providerSurfaceId: "persona.other.v1" });
  const bounded = await repository.listWorkspaceModelCallMetadata({
    workspaceId,
    limit: 1,
    from: new Date("2026-07-12T10:00:00.000Z"),
    to: new Date("2026-07-12T10:00:02.000Z")
  });
  const next = await repository.listWorkspaceModelCallMetadata({
    workspaceId,
    limit: 10,
    from: new Date("2026-07-12T10:00:00.000Z"),
    to: new Date("2026-07-12T10:00:02.000Z"),
    cursor: { startedAt: new Date(bounded.modelCalls[0]!.startedAt), modelCallId: bounded.modelCalls[0]!.modelCallId }
  });

  expect(failed.modelCalls.map((row) => row.modelCallId)).toEqual(["wmc_filter_failed"]);
  expect(surface.modelCalls.map((row) => row.modelCallId)).toEqual(["wmc_filter_surface"]);
  expect(bounded.modelCalls.map((row) => row.modelCallId)).toEqual(["wmc_filter_surface"]);
  expect(next.modelCalls.map((row) => row.modelCallId)).toEqual(["wmc_filter_success"]);

  const expired = await repository.listExpiredCompleteRecords(workspaceId, new Date("2026-07-12T12:00:00.000Z"));
  await repository.finalizeRetentionCleanup(workspaceId, expired.filter((row) => row.modelCallId === "wmc_filter_expired"));

  await expect(repository.getWorkspaceModelCallMetadata(workspaceId, "wmc_filter_expired")).resolves.toBeUndefined();
  await expect(pool.query("SELECT count(*)::int AS count FROM workspace_model_call_capture_outbox WHERE model_call_id = 'wmc_filter_expired'"))
    .resolves.toMatchObject({ rows: [{ count: 0 }] });
  await expect(repository.getWorkspaceModelCallRetentionAggregate(workspaceId)).resolves.toEqual({
    reason: "retention_expired",
    unavailableCount: 1,
    range: {
      oldestStartedAt: "2026-06-01T10:00:00.000Z",
      newestStartedAt: "2026-06-01T10:00:00.000Z"
    }
  });
  await expect(pool.query("SELECT to_jsonb(workspace_model_call_retention_accumulators) AS value FROM workspace_model_call_retention_accumulators WHERE workspace_id = $1", [workspaceId]))
    .resolves.toMatchObject({
      rows: [{
        value: expect.not.objectContaining({ model_call_id: expect.anything(), logical_record: expect.anything(), recovery_copy_key: expect.anything() })
      }]
    });
});

test("uses a session advisory lock to admit one same-workspace projector while distinct workspaces run in parallel", async () => {
  let releaseFirst: (() => void) | undefined;
  const firstEntered = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let firstActive = false;
  const first = repository.withWorkspaceProjectionLock(workspaceId, async () => {
    firstActive = true;
    await firstEntered;
    return "first";
  });
  for (let attempt = 0; attempt < 20 && !firstActive; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const sameWorkspace = await repository.withWorkspaceProjectionLock(workspaceId, async () => "second");
  const crossWorkspace = await repository.withWorkspaceProjectionLock(otherWorkspaceId, async () => "parallel");
  releaseFirst?.();
  const firstResult = await first;

  expect(firstResult).toMatchObject({ acquired: true, value: "first" });
  expect(sameWorkspace).toEqual({ acquired: false });
  expect(crossWorkspace).toMatchObject({ acquired: true, value: "parallel" });
});

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
