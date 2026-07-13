// Deterministic S2 projector tests with faked durable boundaries. DB repository tests cover SQL leases;
// these cases cover immutable-generation/canonical ordering and the visible capacity/collision outcomes.
import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import type { ArtifactStore } from "@persona-memory/object-store";
import type { WorkspaceModelCallRecord } from "@persona-memory/contracts";
import {
  computeWorkspaceModelCallRecordIntegrity,
  type WorkspaceModelCallProjectionJob,
  type WorkspaceModelCallRepository
} from "@persona-memory/db";
import {
  buildWorkspaceModelCallCanonicalKey,
  buildWorkspaceModelCallGenerationKey,
  WorkspaceModelCallProjector,
  workspaceModelCallSnapshotWarningBytes,
  workspaceModelCallSnapshotLimitBytes
} from "./workspace-model-call-projector";

function record(id = "wmc_1", input: unknown = { prompt: "actual effective input" }): WorkspaceModelCallRecord {
  return {
    schemaVersion: "workspace-model-call-record.v1",
    modelCallId: id,
    workspaceId: "workspace_1",
    origin: { kind: "profile_build.extraction", attempt: 1 },
    provider: "ark",
    modelRef: "endpoint_1",
    endpointPath: "/api/v3/responses",
    providerSurfaceId: "profile.extract.v1",
    promptTemplateId: "profile.extract",
    promptVersion: "v1",
    contentHash: "sha256:prompt",
    experimentArm: "baseline",
    promptContractId: "profile.contract.v1",
    supplyLayoutId: "profile.supply.v1",
    responseSchemaId: "schema.profile.v1",
    policyVersion: "policy.v1",
    startedAt: "2026-07-12T10:00:00.000Z",
    completedAt: "2026-07-12T10:00:00.042Z",
    durationMs: 42,
    status: "succeeded",
    parameters: {},
    capture: { state: "complete", completeRecordSha256: "old", redactionVersion: "model-call-redaction.v1", recoveryCopy: { state: "pending" } },
    input: { messagesOrStructuredInput: input, parameters: {} },
    output: { response: { output: "actual model output" } }
  };
}

function sha(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function advancingClock(...values: string[]): () => Date {
  let index = 0;
  return () => new Date(values[Math.min(index++, values.length - 1)]!);
}

function artifactStore(overrides: Partial<ArtifactStore> = {}): ArtifactStore & { put: ReturnType<typeof vi.fn>; putIfAbsent: ReturnType<typeof vi.fn> } {
  const putIfAbsent = vi.fn(async ({ key, body }: { key: string; body: string }) => ({
    disposition: "created" as const,
    reference: { storageUri: `artifact://test/${key}`, storageKey: key, contentType: "application/json", byteLength: Buffer.byteLength(body), sha256: sha(body) }
  }));
  const put = vi.fn(async ({ key, body }: { key: string; body: string }) => ({
    storageUri: `artifact://test/${key}`, storageKey: key, contentType: "application/json", byteLength: Buffer.byteLength(body), sha256: sha(body)
  }));
  return {
    put,
    putIfAbsent,
    get: async () => { throw new Error("not used"); },
    stat: async () => { throw new Error("not used"); },
    delete: async () => undefined,
    uriForKey: (key) => `artifact://test/${key}`,
    ...overrides
  } as ArtifactStore & { put: ReturnType<typeof vi.fn>; putIfAbsent: ReturnType<typeof vi.fn> };
}

function repositoryFixture(
  logicalRecord = record(),
  expired: Array<{ modelCallId: string; workspaceId: string; startedAt: Date; recoveryCopyKey?: string }> = [],
  jobs: readonly WorkspaceModelCallProjectionJob[] = [{
    workspaceId: "workspace_1",
    targetEpoch: 7,
    snapshotAt: new Date("2026-07-12T12:00:00.000Z"),
    attemptCount: 1
  }],
  logicalRecordSha256 = "sha256:db-record"
) {
  const locked = {
    listRetainedCompleteRecords: vi.fn(async (_snapshotAt: Date) => [{
      modelCallId: logicalRecord.modelCallId,
      workspaceId: "workspace_1",
      startedAt: new Date(logicalRecord.startedAt),
      logicalRecord,
      logicalRecordSha256,
      recoveryCopyState: "ready"
    }]),
    listExpiredCompleteRecords: vi.fn(async (_snapshotAt: Date) => expired),
    getProjectionState: async () => ({ workspaceId: "workspace_1", projectedEpoch: 0, generation: 0, availabilityState: "pending", availabilityDetail: {} }),
    markSucceeded: vi.fn(async () => undefined),
    requeue: vi.fn(async () => undefined)
  };
  const repository = {
    scheduleDueRetentionProjectionJobs: vi.fn(async () => []),
    claimRecoveryCopies: async () => [],
    claimProjectionJobs: async () => jobs,
    withWorkspaceProjectionLock: async (_workspaceId: string, callback: (value: typeof locked) => Promise<unknown>) => ({ acquired: true as const, value: await callback(locked) }),
    requeueProjection: vi.fn(async () => undefined),
    finalizeRetentionCleanup: vi.fn(async () => undefined),
    markRetentionCleanupFailed: vi.fn(async () => undefined)
  } as unknown as WorkspaceModelCallRepository;
  return { repository, locked };
}

test("writes deterministic immutable generation then canonical snapshot with direct input and output", async () => {
  const { repository, locked } = repositoryFixture();
  const store = artifactStore();
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1 });
  expect(store.putIfAbsent).toHaveBeenCalledWith(expect.objectContaining({ key: buildWorkspaceModelCallGenerationKey("workspace_1", 7) }));
  expect(store.put).toHaveBeenCalledWith(expect.objectContaining({ key: buildWorkspaceModelCallCanonicalKey("workspace_1") }));
  const canonicalCall = store.put.mock.calls.find(([input]) => input.key === buildWorkspaceModelCallCanonicalKey("workspace_1"));
  const parsed = JSON.parse(canonicalCall?.[0].body as string) as { events: Array<{ input: unknown; output: unknown }> };
  expect(parsed.events[0]).toMatchObject({ input: { messagesOrStructuredInput: { prompt: "actual effective input" } }, output: { response: { output: "actual model output" } } });
  expect(locked.markSucceeded).toHaveBeenCalledWith(expect.objectContaining({ targetEpoch: 7 }));
});

test("preserves embedded and outer DB integrity identities while materializing ready recovery state", async () => {
  const captured = computeWorkspaceModelCallRecordIntegrity(record("wmc_integrity"));
  const { repository } = repositoryFixture(
    captured.materializedRecord,
    [],
    undefined,
    captured.logicalRecordSha256
  );
  const store = artifactStore();
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1 });
  const canonicalCall = store.put.mock.calls.find(
    ([input]) => input.key === buildWorkspaceModelCallCanonicalKey("workspace_1")
  );
  const canonical = JSON.parse(canonicalCall?.[0].body as string) as {
    events: WorkspaceModelCallRecord[];
  };
  const projectedRecord = canonical.events[0]!;
  const projectedIntegrity = computeWorkspaceModelCallRecordIntegrity(projectedRecord);

  expect(projectedRecord.capture.completeRecordSha256).toBe(captured.embeddedPreimageSha256);
  expect(projectedIntegrity.embeddedPreimageSha256).toBe(captured.embeddedPreimageSha256);
  expect(projectedIntegrity.logicalRecordSha256).toBe(captured.logicalRecordSha256);
  expect(projectedRecord.capture.recoveryCopy).toEqual({
    state: "ready",
    sha256: captured.logicalRecordSha256
  });
});

test("never replaces the canonical pointer when an immutable generation checksum diverges", async () => {
  const { repository, locked } = repositoryFixture();
  const store = artifactStore({
    putIfAbsent: vi.fn(async ({ key }: { key: string }) => ({
      disposition: "exists" as const,
      reference: { storageUri: `artifact://test/${key}`, storageKey: key, contentType: "application/json", byteLength: 1, sha256: "different" }
    }))
  });
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsFailed: 1 });
  expect(store.put).not.toHaveBeenCalled();
  expect(locked.requeue).toHaveBeenCalledWith(expect.objectContaining({ errorCode: "immutable_generation_collision", terminal: true }));
});

test("retains the old canonical pointer and publishes no partial/windowed snapshot above 64 MiB", async () => {
  const { repository, locked } = repositoryFixture(record("wmc_large", { payload: "x".repeat(workspaceModelCallSnapshotLimitBytes) }));
  const store = artifactStore();
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsFailed: 1 });
  expect(store.putIfAbsent).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
  expect(locked.requeue).toHaveBeenCalledWith(expect.objectContaining({ errorCode: "snapshot_capacity_exceeded" }));
});

test("publishes a complete canonical warning snapshot at 48 MiB without dropping its record", async () => {
  const { repository, locked } = repositoryFixture(record("wmc_warning", { payload: "x".repeat(workspaceModelCallSnapshotWarningBytes) }));
  const store = artifactStore();
  const diagnostics = vi.fn();
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1", onDiagnostic: diagnostics });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1, projectionsFailed: 0 });
  expect(locked.markSucceeded).toHaveBeenCalledWith(expect.objectContaining({
    availabilityState: "warning",
    availabilityDetail: expect.objectContaining({
      code: "trace_snapshot_capacity_warning",
      warningBytes: workspaceModelCallSnapshotWarningBytes,
      limitBytes: workspaceModelCallSnapshotLimitBytes,
      retainedCount: 1
    })
  }));
  expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({
    event: "trace_snapshot_capacity_warning",
    warningBytes: workspaceModelCallSnapshotWarningBytes,
    limitBytes: workspaceModelCallSnapshotLimitBytes
  }));
  const canonicalCall = store.put.mock.calls.find(([input]) => input.key === buildWorkspaceModelCallCanonicalKey("workspace_1"));
  const canonical = JSON.parse(canonicalCall?.[0].body as string) as {
    availability: Record<string, unknown>;
    events: Array<{ modelCallId: string; input: unknown; output: unknown }>;
  };
  expect(canonical.availability).toMatchObject({
    code: "trace_snapshot_capacity_warning",
    warningBytes: workspaceModelCallSnapshotWarningBytes,
    limitBytes: workspaceModelCallSnapshotLimitBytes,
    retainedCount: 1
  });
  expect(canonical.events).toHaveLength(1);
  expect(canonical.events[0]?.modelCallId).toBe("wmc_warning");
});

test("retries the immutable recovery copy with the exact DB logical body after an interrupted write", async () => {
  const logicalRecord = record("wmc_recovery");
  const markReady = vi.fn(async () => undefined);
  const repository = {
    scheduleDueRetentionProjectionJobs: async () => [],
    claimRecoveryCopies: vi
      .fn()
      .mockResolvedValueOnce([{
        modelCallId: logicalRecord.modelCallId,
        workspaceId: logicalRecord.workspaceId,
        logicalRecord,
        logicalRecordSha256: "sha256:db-record",
        logicalRecordBytes: 1,
        recoveryCopyState: "writing",
        attemptCount: 1
      }])
      .mockResolvedValueOnce([{
        modelCallId: logicalRecord.modelCallId,
        workspaceId: logicalRecord.workspaceId,
        logicalRecord,
        logicalRecordSha256: "sha256:db-record",
        logicalRecordBytes: 1,
        recoveryCopyState: "missing",
        attemptCount: 2
      }]),
    claimProjectionJobs: async () => [],
    markRecoveryCopyReady: markReady,
    markRecoveryCopyMissing: vi.fn(async () => undefined),
    markRecoveryCopyCollision: vi.fn(async () => undefined)
  } as unknown as WorkspaceModelCallRepository;
  const store = artifactStore();
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await projector.runOnce();
  await projector.runOnce();

  expect(store.putIfAbsent.mock.calls.map(([input]) => input.body)).toEqual([store.putIfAbsent.mock.calls[0]?.[0].body, store.putIfAbsent.mock.calls[0]?.[0].body]);
  expect(JSON.parse(store.putIfAbsent.mock.calls[0]?.[0].body as string)).toMatchObject({
    capture: { completeRecordSha256: "old", recoveryCopy: { state: "pending" } }
  });
  expect(markReady).toHaveBeenCalledTimes(2);
});

test("retries a canonical-put interruption with byte-identical epoch generation despite an advancing wall clock", async () => {
  const wallClock = advancingClock("2026-07-12T12:00:00.000Z", "2026-07-27T12:00:00.000Z");
  const persistedSnapshotAt = wallClock();
  const { repository, locked } = repositoryFixture(record(), [], [{
    workspaceId: "workspace_1",
    targetEpoch: 7,
    snapshotAt: persistedSnapshotAt,
    attemptCount: 1
  }]);
  const store = artifactStore({
    put: vi
      .fn()
      .mockRejectedValueOnce(new Error("canonical store unavailable"))
      .mockImplementation(async ({ key, body }: { key: string; body: string }) => ({
        storageUri: `artifact://test/${key}`,
        storageKey: key,
        contentType: "application/json",
        byteLength: Buffer.byteLength(body),
        sha256: sha(body)
      }))
  });
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsFailed: 1 });
  // A real wall clock can cross a retention boundary while the database-held epoch cutoff remains fixed.
  expect(wallClock().getTime()).toBeGreaterThan(persistedSnapshotAt.getTime());
  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1 });

  expect(locked.listRetainedCompleteRecords).toHaveBeenNthCalledWith(1, persistedSnapshotAt);
  expect(locked.listRetainedCompleteRecords).toHaveBeenNthCalledWith(2, persistedSnapshotAt);
  expect(locked.listExpiredCompleteRecords).toHaveBeenNthCalledWith(1, persistedSnapshotAt);
  expect(locked.listExpiredCompleteRecords).toHaveBeenNthCalledWith(2, persistedSnapshotAt);
  expect(store.putIfAbsent.mock.calls.map(([input]) => input.body)).toEqual([
    store.putIfAbsent.mock.calls[0]?.[0].body,
    store.putIfAbsent.mock.calls[0]?.[0].body
  ]);
  expect(store.put).toHaveBeenCalledTimes(2);
  expect(locked.markSucceeded).toHaveBeenCalledTimes(1);
  expect(locked.requeue).toHaveBeenCalledWith(expect.objectContaining({ errorCode: "projection_failed" }));
});

test("replays a matching generation after a state-commit interruption without changing its body as wall time advances", async () => {
  const wallClock = advancingClock("2026-07-12T12:00:00.000Z", "2026-07-27T12:00:00.000Z");
  const persistedSnapshotAt = wallClock();
  const { repository, locked } = repositoryFixture(record(), [], [{
    workspaceId: "workspace_1",
    targetEpoch: 7,
    snapshotAt: persistedSnapshotAt,
    attemptCount: 1
  }]);
  locked.markSucceeded.mockRejectedValueOnce(new Error("state commit interrupted"));
  const store = artifactStore();
  const projector = new WorkspaceModelCallProjector({
    repository,
    artifactStore: store,
    workerId: "worker_1"
  });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsFailed: 1 });
  expect(wallClock().getTime()).toBeGreaterThan(persistedSnapshotAt.getTime());
  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1 });

  expect(locked.listRetainedCompleteRecords).toHaveBeenNthCalledWith(1, persistedSnapshotAt);
  expect(locked.listRetainedCompleteRecords).toHaveBeenNthCalledWith(2, persistedSnapshotAt);
  expect(locked.listExpiredCompleteRecords).toHaveBeenNthCalledWith(1, persistedSnapshotAt);
  expect(locked.listExpiredCompleteRecords).toHaveBeenNthCalledWith(2, persistedSnapshotAt);
  expect(store.putIfAbsent.mock.calls.map(([input]) => input.body)).toEqual([store.putIfAbsent.mock.calls[0]?.[0].body, store.putIfAbsent.mock.calls[0]?.[0].body]);
  expect(store.put).toHaveBeenCalledTimes(2);
  expect(locked.requeue).toHaveBeenCalledWith(expect.objectContaining({ errorCode: "projection_failed" }));
});

test("uses a new epoch for an evolved retention cutoff instead of colliding with the prior immutable generation", async () => {
  const retainedAtFirstCutoff = record("wmc_retention_boundary");
  const firstSnapshotAt = new Date("2026-07-12T12:00:00.000Z");
  const evolvedSnapshotAt = new Date("2026-07-27T12:00:00.000Z");
  const expired = [{
    modelCallId: retainedAtFirstCutoff.modelCallId,
    workspaceId: "workspace_1",
    startedAt: new Date(retainedAtFirstCutoff.startedAt),
    recoveryCopyKey: "workspace_1/trace/model-calls/wmc_retention_boundary.json"
  }];
  const jobs: WorkspaceModelCallProjectionJob[] = [
    { workspaceId: "workspace_1", targetEpoch: 7, snapshotAt: firstSnapshotAt, attemptCount: 1 },
    { workspaceId: "workspace_1", targetEpoch: 8, snapshotAt: evolvedSnapshotAt, attemptCount: 1 }
  ];
  const { repository, locked } = repositoryFixture(retainedAtFirstCutoff, [], jobs);
  let claimIndex = 0;
  (repository as unknown as { claimProjectionJobs(workerId: string, limit: number): Promise<WorkspaceModelCallProjectionJob[]> }).claimProjectionJobs = async () => {
    const job = jobs[claimIndex++];
    return job === undefined ? [] : [job];
  };
  locked.listRetainedCompleteRecords = vi.fn(async (snapshotAt: Date) => {
    expect(snapshotAt).toEqual(expect.any(Date));
    return snapshotAt.getTime() === firstSnapshotAt.getTime()
      ? [{
          modelCallId: retainedAtFirstCutoff.modelCallId,
          workspaceId: "workspace_1",
          startedAt: new Date(retainedAtFirstCutoff.startedAt),
          logicalRecord: retainedAtFirstCutoff,
          logicalRecordSha256: "sha256:db-record",
          recoveryCopyState: "ready"
        }]
      : [];
  });
  locked.listExpiredCompleteRecords = vi.fn(async (snapshotAt: Date) => (
    snapshotAt.getTime() === evolvedSnapshotAt.getTime() ? expired : []
  ));
  const store = artifactStore();
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1, projectionsFailed: 0 });
  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1, projectionsFailed: 0 });

  expect(store.putIfAbsent.mock.calls.map(([input]) => input.key)).toEqual([
    buildWorkspaceModelCallGenerationKey("workspace_1", 7),
    buildWorkspaceModelCallGenerationKey("workspace_1", 8)
  ]);
  expect(store.putIfAbsent.mock.calls[0]?.[0].body).not.toEqual(store.putIfAbsent.mock.calls[1]?.[0].body);
  expect(store.put).toHaveBeenCalledTimes(2);
});

test("persists and requeues a failed post-publication retention cleanup", async () => {
  const expired = [{
    modelCallId: "wmc_expired",
    workspaceId: "workspace_1",
    startedAt: new Date("2026-06-01T00:00:00.000Z"),
    recoveryCopyKey: "workspace_1/trace/model-calls/wmc_expired.json"
  }];
  const { repository } = repositoryFixture(record(), expired);
  const store = artifactStore({ delete: async () => { throw new Error("minio unavailable"); } });
  const projector = new WorkspaceModelCallProjector({ repository, artifactStore: store, workerId: "worker_1" });

  await expect(projector.runOnce()).resolves.toMatchObject({ projectionsPublished: 1 });
  const markRetentionCleanupFailed = (repository as unknown as { markRetentionCleanupFailed: ReturnType<typeof vi.fn> }).markRetentionCleanupFailed;
  expect(markRetentionCleanupFailed).toHaveBeenCalledWith(expect.objectContaining({
    workspaceId: "workspace_1",
    availabilityDetail: expect.objectContaining({ code: "retention_cleanup_failed", expiredCount: 1 })
  }));
});
