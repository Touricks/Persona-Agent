// Real-Postgres S2 retention integration: an otherwise quiet workspace must generate exactly one
// retention epoch, publish the visible gap at its persisted cutoff, and clean only after publication.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { WorkspaceModelCallMetadata, WorkspaceModelCallRecord } from "@persona-memory/contracts";
import {
  computeWorkspaceModelCallRecordIntegrity,
  WorkspaceModelCallRepository,
  workspaceModelCallRetentionMs
} from "@persona-memory/db";
import { LocalArtifactStore, type ArtifactStore } from "@persona-memory/object-store";
import {
  buildWorkspaceModelCallCanonicalKey,
  buildWorkspaceModelCallRecoveryKey,
  WorkspaceModelCallProjector
} from "./workspace-model-call-projector";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_workspace_model_projector_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new WorkspaceModelCallRepository(pool);
const workspaceId = "workspace_model_projector_retention";
let artifactRoot = "";

beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
  artifactRoot = await mkdtemp(join(tmpdir(), "persona-workspace-model-projector-"));
});

afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
  await rm(artifactRoot, { recursive: true, force: true });
});

beforeEach(async () => {
  await pool.query("DELETE FROM workspaces");
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, "Projector retention"]);
  await rm(artifactRoot, { recursive: true, force: true });
});

test("quiet workspace schedules one fixed retention epoch, publishes its gap, then cleans recovery and DB bodies", async () => {
  const initialNow = await databaseNow();
  const input = captureInput(initialNow);
  const observed = observedArtifactStore();
  let clock = initialNow;
  const projector = new WorkspaceModelCallProjector({
    repository,
    artifactStore: observed.store,
    workerId: "postgres_retention_projector",
    now: () => clock
  });

  await repository.capture(input);
  await expect(projector.runOnce()).resolves.toMatchObject({ retentionScheduled: 0, projectionsPublished: 1 });
  await expect(projectionEpochs()).resolves.toEqual({ desiredEpoch: 2, projectedEpoch: 2 });

  const currentCanonical = JSON.parse(
    Buffer.from((await observed.store.get(buildWorkspaceModelCallCanonicalKey(workspaceId))).body).toString("utf8")
  ) as { events: WorkspaceModelCallRecord[] };
  const currentRecord = currentCanonical.events[0]!;
  const dbIntegrity = await repository.getWorkspaceModelCallReadIntegrity(workspaceId, input.metadata.modelCallId);
  const canonicalIntegrity = computeWorkspaceModelCallRecordIntegrity(currentRecord);
  expect(currentRecord.capture.completeRecordSha256).toBe(canonicalIntegrity.embeddedPreimageSha256);
  expect(canonicalIntegrity.logicalRecordSha256).toBe(dbIntegrity?.captureSha256);
  expect(canonicalIntegrity.logicalRecordSha256).toBe(dbIntegrity?.logicalRecordSha256);
  expect(currentRecord.capture.recoveryCopy).toEqual({
    state: "ready",
    sha256: canonicalIntegrity.logicalRecordSha256
  });

  // No new capture or recovery-state mutation occurs after this point: the only change is wall time.
  clock = new Date(initialNow.getTime() + workspaceModelCallRetentionMs + 1);
  await expect(projector.runOnce()).resolves.toMatchObject({
    recoveryClaimed: 0,
    retentionScheduled: 1,
    projectionsPublished: 1
  });
  await expect(projectionEpochs()).resolves.toEqual({ desiredEpoch: 3, projectedEpoch: 3 });

  const job = await pool.query<{ desired_epoch_snapshot_at: Date; attempt_count: number; status: string; lease_owner: string | null; next_attempt_at: Date | null }>(
    "SELECT desired_epoch_snapshot_at, attempt_count, status, lease_owner, next_attempt_at FROM workspace_model_call_projection_jobs WHERE workspace_id = $1",
    [workspaceId]
  );
  expect(job.rows[0]).toMatchObject({
    desired_epoch_snapshot_at: clock,
    attempt_count: 1,
    status: "pending",
    lease_owner: null,
    next_attempt_at: null
  });

  const canonical = JSON.parse(Buffer.from((await observed.store.get(buildWorkspaceModelCallCanonicalKey(workspaceId))).body).toString("utf8")) as {
    generation: number;
    availability: { retention: Record<string, unknown> };
    events: unknown[];
  };
  expect(canonical).toMatchObject({
    generation: 3,
    availability: {
      retention: {
        unavailableCount: 1,
        reason: "retention_expired",
        range: { oldestStartedAt: initialNow.toISOString(), newestStartedAt: initialNow.toISOString() }
      }
    },
    events: []
  });

  // The delete hook sees canonical state committed while the full DB body remains, proving cleanup order.
  expect(observed.deleteObservations).toEqual([{
    key: buildWorkspaceModelCallRecoveryKey(workspaceId, input.metadata.modelCallId),
    projectedEpoch: 3,
    eventRowsBeforeDelete: 1,
    outboxRowsBeforeDelete: 1
  }]);
  await expect(pool.query("SELECT count(*)::int AS count FROM workspace_model_call_events WHERE workspace_id = $1", [workspaceId]))
    .resolves.toMatchObject({ rows: [{ count: 0 }] });
  await expect(pool.query("SELECT count(*)::int AS count FROM workspace_model_call_capture_outbox WHERE workspace_id = $1", [workspaceId]))
    .resolves.toMatchObject({ rows: [{ count: 0 }] });
  await expect(observed.store.get(buildWorkspaceModelCallRecoveryKey(workspaceId, input.metadata.modelCallId))).rejects.toThrow();

  // A duplicate idle cadence sees no expired complete row and cannot create a fourth epoch.
  await expect(projector.runOnce()).resolves.toMatchObject({ retentionScheduled: 0, projectionsClaimed: 0 });
  await expect(projectionEpochs()).resolves.toEqual({ desiredEpoch: 3, projectedEpoch: 3 });
});

function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "../../packages/db/migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }
  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

async function databaseNow(): Promise<Date> {
  const result = await pool.query<{ now: Date }>("SELECT now()");
  return result.rows[0]!.now;
}

async function projectionEpochs(): Promise<{ desiredEpoch: number; projectedEpoch: number }> {
  const result = await pool.query<{ desired_epoch: number; projected_epoch: number }>(
    `SELECT job.desired_epoch, state.projected_epoch
       FROM workspace_model_call_projection_jobs job
       JOIN workspace_model_call_projection_states state ON state.workspace_id = job.workspace_id
      WHERE job.workspace_id = $1`,
    [workspaceId]
  );
  return { desiredEpoch: result.rows[0]!.desired_epoch, projectedEpoch: result.rows[0]!.projected_epoch };
}

function captureInput(startedAt: Date): { metadata: WorkspaceModelCallMetadata; logicalRecord: WorkspaceModelCallRecord } {
  const modelCallId = "wmc_quiet_workspace";
  const completedAt = new Date(startedAt.getTime() + 42);
  const metadata: WorkspaceModelCallMetadata = {
    modelCallId,
    workspaceId,
    origin: { kind: "profile_build.extraction", profileBuildRunId: "run_retention", section: "identity", attempt: 1 },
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
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    durationMs: 42,
    status: "succeeded",
    parameters: {},
    captureState: "payload_pending"
  };
  return {
    metadata,
    logicalRecord: {
      schemaVersion: "workspace-model-call-record.v1",
      modelCallId,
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
      parameters: metadata.parameters,
      capture: {
        state: "complete",
        completeRecordSha256: "pending-db-sha256",
        redactionVersion: "model-call-redaction.v1",
        recoveryCopy: { state: "pending" }
      },
      input: { messagesOrStructuredInput: { prompt: "quiet retention input" }, parameters: {} },
      output: { response: { answer: "quiet retention output" } }
    }
  };
}

function observedArtifactStore(): {
  store: ArtifactStore;
  deleteObservations: Array<{ key: string; projectedEpoch: number; eventRowsBeforeDelete: number; outboxRowsBeforeDelete: number }>;
} {
  const base = new LocalArtifactStore({ rootDir: artifactRoot });
  const deleteObservations: Array<{ key: string; projectedEpoch: number; eventRowsBeforeDelete: number; outboxRowsBeforeDelete: number }> = [];
  return {
    store: {
      put: (input) => base.put(input),
      putIfAbsent: (input) => base.putIfAbsent(input),
      get: (key) => base.get(key),
      stat: (key) => base.stat(key),
      delete: async (key) => {
        const [state, eventRows, outboxRows] = await Promise.all([
          pool.query<{ projected_epoch: number }>("SELECT projected_epoch FROM workspace_model_call_projection_states WHERE workspace_id = $1", [workspaceId]),
          pool.query<{ count: number }>("SELECT count(*)::int AS count FROM workspace_model_call_events WHERE workspace_id = $1", [workspaceId]),
          pool.query<{ count: number }>("SELECT count(*)::int AS count FROM workspace_model_call_capture_outbox WHERE workspace_id = $1", [workspaceId])
        ]);
        deleteObservations.push({
          key,
          projectedEpoch: state.rows[0]!.projected_epoch,
          eventRowsBeforeDelete: eventRows.rows[0]!.count,
          outboxRowsBeforeDelete: outboxRows.rows[0]!.count
        });
        await base.delete(key);
      },
      uriForKey: (key) => base.uriForKey(key)
    },
    deleteObservations
  };
}
