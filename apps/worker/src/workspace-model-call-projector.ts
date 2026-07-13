// ADR-022 recovery-copy worker and serialized canonical snapshot projector. Object storage is never an
// append log: the projector materializes every retained complete record, writes an immutable generation,
// then intentionally replaces only the canonical pointer while holding the workspace advisory lock.
import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import type { ArtifactStore } from "@persona-memory/object-store";
import { ArtifactImmutableCollisionError } from "@persona-memory/object-store";
import {
  stableJsonStringify,
  type WorkspaceModelCallProjectionJob,
  type WorkspaceModelCallProjectionLock,
  type WorkspaceModelCallRecoveryCopyRow,
  type WorkspaceModelCallRepository
} from "@persona-memory/db";
import type { WorkspaceModelCallRecord } from "@persona-memory/contracts";
import { redactSecretText } from "./redact-secrets";

export const workspaceModelCallSnapshotWarningBytes = 48 * 1024 * 1024;
export const workspaceModelCallSnapshotLimitBytes = 64 * 1024 * 1024;
export const workspaceModelCallProjectionRetryDelaysMs = [1_000, 5_000, 30_000, 120_000, 600_000] as const;

export interface WorkspaceModelCallProjectorInput {
  repository: WorkspaceModelCallRepository;
  artifactStore: ArtifactStore;
  workerId?: string;
  now?: () => Date;
  onDiagnostic?: (diagnostic: Record<string, unknown>) => void;
}

export interface WorkspaceModelCallProjectorRunResult {
  recoveryClaimed: number;
  recoveryReady: number;
  recoveryMissing: number;
  recoveryCollisions: number;
  retentionScheduled: number;
  projectionsClaimed: number;
  projectionsPublished: number;
  projectionsLockMissed: number;
  projectionsFailed: number;
}

export class WorkspaceModelCallProjector {
  private readonly workerId: string;
  private readonly now: () => Date;

  constructor(private readonly input: WorkspaceModelCallProjectorInput) {
    this.workerId = input.workerId ?? `workspace-model-call-projector_${randomUUID()}`;
    this.now = input.now ?? (() => new Date());
  }

  // Runs bounded retention scheduling, recovery, and projection work. The caller schedules this at
  // one-second idle cadence; no provider response path awaits it. The repository-owned retention
  // scheduler is deliberately before projection claims so a quiet workspace becomes claimable as soon
  // as its complete records cross the fixed retention cutoff.
  async runOnce(): Promise<WorkspaceModelCallProjectorRunResult> {
    const scheduled = await this.input.repository.scheduleDueRetentionProjectionJobs(this.now(), 100);
    const recovery = await this.writeRecoveryCopies();
    const jobs = await this.input.repository.claimProjectionJobs(this.workerId, 100);
    const outcomes = await Promise.all(jobs.map((job) => this.projectWorkspace(job)));
    return {
      ...recovery,
      retentionScheduled: scheduled.length,
      projectionsClaimed: jobs.length,
      projectionsPublished: outcomes.filter((outcome) => outcome === "published").length,
      projectionsLockMissed: outcomes.filter((outcome) => outcome === "lock_missed").length,
      projectionsFailed: outcomes.filter((outcome) => outcome === "failed").length
    };
  }

  private async writeRecoveryCopies(): Promise<Pick<WorkspaceModelCallProjectorRunResult, "recoveryClaimed" | "recoveryReady" | "recoveryMissing" | "recoveryCollisions">> {
    const rows = await this.input.repository.claimRecoveryCopies(this.workerId, 100);
    const outcomes = await Promise.all(rows.map((row) => this.writeRecoveryCopy(row)));
    return {
      recoveryClaimed: rows.length,
      recoveryReady: outcomes.filter((outcome) => outcome === "ready").length,
      recoveryMissing: outcomes.filter((outcome) => outcome === "missing").length,
      recoveryCollisions: outcomes.filter((outcome) => outcome === "collision").length
    };
  }

  private async writeRecoveryCopy(row: WorkspaceModelCallRecoveryCopyRow): Promise<"ready" | "missing" | "collision"> {
    const key = buildWorkspaceModelCallRecoveryKey(row.workspaceId, row.modelCallId);
    try {
      // The recovery object is a byte-identical immutable copy of the DB outbox record. Its live delivery
      // status belongs to the snapshot only; changing it on retries would turn a resumable put into a
      // divergent immutable payload collision.
      const body = stableJsonStringify(row.logicalRecord);
      const stored = await this.input.artifactStore.putIfAbsent({ key, body, contentType: "application/json" });
      if (stored.reference.sha256 !== sha256Hex(body)) {
        throw new ArtifactImmutableCollisionError(key, sha256Hex(body), stored.reference.sha256);
      }
      await this.input.repository.markRecoveryCopyReady({
        modelCallId: row.modelCallId,
        workerId: this.workerId,
        recoveryCopyKey: key,
        sha256: stored.reference.sha256
      });
      return "ready";
    } catch (error) {
      const redacted = redactError(error);
      if (error instanceof ArtifactImmutableCollisionError) {
        await this.input.repository.markRecoveryCopyCollision({ modelCallId: row.modelCallId, workerId: this.workerId, redactedError: redacted });
        this.emit({ event: "immutable_payload_collision", workspaceId: row.workspaceId, modelCallId: row.modelCallId });
        return "collision";
      }
      await this.input.repository.markRecoveryCopyMissing({
        modelCallId: row.modelCallId,
        workerId: this.workerId,
        redactedError: redacted,
        delayMs: retryDelayForAttempt(row.attemptCount)
      });
      this.emit({ event: "payload_missing", workspaceId: row.workspaceId, modelCallId: row.modelCallId });
      return "missing";
    }
  }

  private async projectWorkspace(job: WorkspaceModelCallProjectionJob): Promise<"published" | "lock_missed" | "failed"> {
    const locked = await this.input.repository.withWorkspaceProjectionLock(job.workspaceId, async (projection) => {
      try {
        return await this.projectLocked(job, projection);
      } catch (error) {
        const terminal = error instanceof ArtifactImmutableCollisionError;
        await projection.requeue({
          workerId: this.workerId,
          errorCode: terminal ? "immutable_generation_collision" : "projection_failed",
          redactedError: redactError(error),
          delayMs: retryDelayForAttempt(job.attemptCount),
          terminal,
          ...(terminal ? { availabilityDetail: { targetEpoch: job.targetEpoch } } : {})
        });
        this.emit({
          event: terminal ? "immutable_generation_collision" : "workspace_model_call_projection_failed",
          workspaceId: job.workspaceId,
          targetEpoch: job.targetEpoch
        });
        return "failed" as const;
      }
    });
    if (!locked.acquired) {
      await this.input.repository.requeueProjection({
        workspaceId: job.workspaceId,
        workerId: this.workerId,
        errorCode: "projection_lock_contended",
        redactedError: "workspace projection lock is held by another worker",
        delayMs: workspaceModelCallProjectionRetryDelaysMs[0]
      });
      return "lock_missed";
    }
    return locked.value;
  }

  private async projectLocked(job: WorkspaceModelCallProjectionJob, projection: WorkspaceModelCallProjectionLock): Promise<"published" | "failed"> {
    // `snapshotAt` is persisted atomically with the target desired epoch. It is the only retention
    // cutoff and materialization timestamp for this generation: a crash/retry of epoch-N must never
    // change candidate bytes merely because wall time advanced across a retention boundary.
    // `projection` owns one locked pg connection. Keep these reads serialized: node-postgres no longer
    // permits concurrent `client.query()` calls on that connection, and the advisory lock still prevents
    // another same-workspace projector from interleaving the materialization.
    const records = await projection.listRetainedCompleteRecords(job.snapshotAt);
    const expired = await projection.listExpiredCompleteRecords(job.snapshotAt);
    const previous = await projection.getProjectionState();
    const retentionAvailability = buildSnapshotAvailability(expired);
    const snapshotBase = {
      schemaVersion: "workspace-model-call-events.snapshot.v1",
      workspaceId: job.workspaceId,
      generation: job.targetEpoch,
      consistency: "eventual",
      updatedAt: job.snapshotAt.toISOString(),
      order: ["startedAt:asc", "modelCallId:asc"],
      events: records.map((record) => withCurrentCaptureState(record.logicalRecord, record.logicalRecordSha256, record.recoveryCopyState))
    };
    let availability: Record<string, unknown> = retentionAvailability;
    let body = stableJsonStringify({ ...snapshotBase, availability });
    let bytes = Buffer.byteLength(body, "utf8");
    if (bytes >= workspaceModelCallSnapshotWarningBytes) {
      availability = {
        ...retentionAvailability,
        code: "trace_snapshot_capacity_warning",
        candidateBytes: bytes,
        warningBytes: workspaceModelCallSnapshotWarningBytes,
        limitBytes: workspaceModelCallSnapshotLimitBytes,
        retainedCount: records.length
      };
      // The canonical artifact itself carries the warning. Re-measure after adding that explicit
      // availability detail: a candidate just under the hard limit can cross it once the warning is
      // embedded, in which case it must fail rather than publish an oversized snapshot.
      body = stableJsonStringify({ ...snapshotBase, availability });
      bytes = Buffer.byteLength(body, "utf8");
      availability.candidateBytes = bytes;
      body = stableJsonStringify({ ...snapshotBase, availability });
      bytes = Buffer.byteLength(body, "utf8");
    }
    if (bytes > workspaceModelCallSnapshotLimitBytes) {
      const detail = {
        code: "snapshot_capacity_exceeded",
        candidateBytes: bytes,
        limitBytes: workspaceModelCallSnapshotLimitBytes,
        retainedCount: records.length,
        retainedRange: rangeFor(records.map((record) => record.startedAt)),
        priorGeneration: previous?.generation ?? 0
      };
      await projection.requeue({
        workerId: this.workerId,
        errorCode: "snapshot_capacity_exceeded",
        redactedError: "canonical snapshot candidate exceeds 64 MiB",
        delayMs: retryDelayForAttempt(job.attemptCount),
        availabilityDetail: detail
      });
      this.emit({ event: "snapshot_capacity_exceeded", workspaceId: job.workspaceId, ...detail });
      return "failed";
    }
    if (bytes >= workspaceModelCallSnapshotWarningBytes) {
      this.emit({
        event: "trace_snapshot_capacity_warning",
        workspaceId: job.workspaceId,
        candidateBytes: bytes,
        warningBytes: workspaceModelCallSnapshotWarningBytes,
        limitBytes: workspaceModelCallSnapshotLimitBytes
      });
    }

    const canonicalSha256 = sha256Hex(body);
    const generationKey = buildWorkspaceModelCallGenerationKey(job.workspaceId, job.targetEpoch);
    const generation = await this.input.artifactStore.putIfAbsent({ key: generationKey, body, contentType: "application/json" });
    if (generation.reference.sha256 !== canonicalSha256) {
      throw new ArtifactImmutableCollisionError(generationKey, canonicalSha256, generation.reference.sha256);
    }
    // Deliberate overwrite: this is the single lock-serialized canonical pointer, never an append/CAS log.
    await this.input.artifactStore.put({
      key: buildWorkspaceModelCallCanonicalKey(job.workspaceId),
      body,
      contentType: "application/json"
    });
    await projection.markSucceeded({
      workerId: this.workerId,
      targetEpoch: job.targetEpoch,
      canonicalSha256,
      canonicalBytes: bytes,
      availabilityState: bytes >= workspaceModelCallSnapshotWarningBytes ? "warning" : "current",
      availabilityDetail: availability
    });

    // Cleanup comes strictly after a canonical generation publishing the retention gap and the DB state
    // commit. A failed delete leaves body truth intact and is retried by a later projection/cleanup pass.
    if (expired.length > 0) {
      try {
        await Promise.all(
          expired
            .flatMap((record) => record.recoveryCopyKey === undefined ? [] : [record.recoveryCopyKey])
            .map((key) => this.input.artifactStore.delete(key))
        );
        await this.input.repository.finalizeRetentionCleanup(job.workspaceId, expired);
      } catch (error) {
        const redactedError = redactError(error);
        const availabilityDetail = {
          code: "retention_cleanup_failed",
          expiredCount: expired.length,
          range: rangeFor(expired.map((record) => record.startedAt)),
          retention: {
            reason: "retention_expired",
            unavailableCount: expired.length,
            range: rangeFor(expired.map((record) => record.startedAt))
          }
        };
        await this.input.repository.markRetentionCleanupFailed({
          workspaceId: job.workspaceId,
          redactedError,
          delayMs: retryDelayForAttempt(job.attemptCount),
          availabilityDetail
        });
        this.emit({ event: "retention_cleanup_failed", workspaceId: job.workspaceId, ...availabilityDetail });
      }
    }
    return "published";
  }

  private emit(diagnostic: Record<string, unknown>): void {
    this.input.onDiagnostic?.(diagnostic);
  }
}

export function buildWorkspaceModelCallRecoveryKey(workspaceId: string, modelCallId: string): string {
  return `${workspaceId}/trace/model-calls/${modelCallId}.json`;
}

export function buildWorkspaceModelCallGenerationKey(workspaceId: string, targetEpoch: number): string {
  return `${workspaceId}/trace/events.generations/epoch-${targetEpoch}.json`;
}

export function buildWorkspaceModelCallCanonicalKey(workspaceId: string): string {
  return `${workspaceId}/trace/events.json`;
}

export function retryDelayForAttempt(attemptCount: number): number {
  return workspaceModelCallProjectionRetryDelaysMs[Math.min(Math.max(attemptCount - 1, 0), workspaceModelCallProjectionRetryDelaysMs.length - 1)]!;
}

function withCurrentCaptureState(
  record: WorkspaceModelCallRecord,
  logicalRecordSha256: string,
  recoveryCopyState: string
): WorkspaceModelCallRecord {
  return {
    ...record,
    capture: {
      ...record.capture,
      recoveryCopy: {
        state: recoveryCopyState === "ready" ? "ready" : "missing",
        ...(recoveryCopyState === "ready" ? { sha256: logicalRecordSha256 } : {})
      }
    }
  };
}

function buildSnapshotAvailability(expired: readonly { startedAt: Date }[]): Record<string, unknown> {
  return {
    snapshotState: "current",
    retention: expired.length === 0
      ? { unavailableCount: 0, reason: null }
      : { unavailableCount: expired.length, reason: "retention_expired", range: rangeFor(expired.map((record) => record.startedAt)) }
  };
}

function rangeFor(values: readonly Date[]): { oldestStartedAt?: string; newestStartedAt?: string } {
  const oldest = values[0];
  const newest = values.at(-1);
  return {
    ...(oldest === undefined ? {} : { oldestStartedAt: oldest.toISOString() }),
    ...(newest === undefined ? {} : { newestStartedAt: newest.toISOString() })
  };
}

function sha256Hex(body: string): string {
  return createHash("sha256").update(body, "utf8").digest("hex");
}

function redactError(error: unknown): string {
  return redactSecretText(error instanceof Error ? error.message : String(error)).slice(0, 1_000);
}
