// ADR-022 Postgres write truth for workspace-wide model-call observability. This repository never reads
// legacy provider_traces or persona_chat_model_call_refs: captures, recovery copies, and projections have
// their own atomic transaction and retry protocol.
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import type { Pool, PoolClient } from "pg";
import type {
  WorkspaceModelCallCaptureFailure,
  WorkspaceModelCallMetadata,
  WorkspaceModelCallRecord,
  WorkspaceModelCallRetentionAvailability
} from "@persona-memory/contracts";

export const workspaceModelCallCompleteRecordLimitBytes = 2 * 1024 * 1024;
export const workspaceModelCallRetentionMs = 14 * 24 * 60 * 60 * 1000;
export const workspaceModelCallRecoveryLeaseMs = 30_000;
export const workspaceModelCallProjectionLeaseMs = 30_000;

export type WorkspaceModelCallRecoveryCopyState = "pending" | "writing" | "ready" | "missing" | "collision" | "expired";
export type WorkspaceModelCallProjectionJobStatus = "pending" | "projecting" | "retryable" | "failed";

export interface CaptureWorkspaceModelCallInput {
  metadata: WorkspaceModelCallMetadata;
  logicalRecord: WorkspaceModelCallRecord;
}

export interface CaptureWorkspaceModelCallResult {
  modelCallId: string;
  disposition: "created" | "idempotent";
  desiredEpoch: number;
  completeRecordRetained: boolean;
  recordBytes: number;
  recordSha256: string;
}

export interface WorkspaceModelCallRecoveryCopyRow {
  modelCallId: string;
  workspaceId: string;
  logicalRecord: WorkspaceModelCallRecord;
  logicalRecordSha256: string;
  logicalRecordBytes: number;
  recoveryCopyState: WorkspaceModelCallRecoveryCopyState;
  attemptCount: number;
}

export interface WorkspaceModelCallProjectionJob {
  workspaceId: string;
  targetEpoch: number;
  snapshotAt: Date;
  attemptCount: number;
}

export interface WorkspaceModelCallProjectionState {
  workspaceId: string;
  projectedEpoch: number;
  generation: number;
  canonicalSha256?: string;
  canonicalBytes?: number;
  availabilityState: string;
  availabilityDetail: Record<string, unknown>;
  lastProjectedAt?: Date;
}

export interface WorkspaceModelCallProjectionReadState extends WorkspaceModelCallProjectionState {
  desiredEpoch: number;
  desiredEpochSnapshotAt: Date;
  jobStatus: WorkspaceModelCallProjectionJobStatus;
  lastErrorCode?: string;
}

export interface ListWorkspaceModelCallMetadataInput {
  workspaceId: string;
  limit: number;
  status?: WorkspaceModelCallMetadata["status"];
  modelRef?: string;
  providerSurfaceId?: string;
  from?: Date;
  to?: Date;
  cursor?: {
    startedAt: Date;
    modelCallId: string;
  };
}

export type WorkspaceModelCallRetentionAggregate = WorkspaceModelCallRetentionAvailability;

export interface WorkspaceModelCallMetadataPage {
  modelCalls: WorkspaceModelCallMetadata[];
  hasMore: boolean;
}

// Internal-only identity facts for a canonical-detail read. These checksums never cross the API
// boundary: the API uses them to prove that an event in events.json is the same immutable complete
// record captured with the metadata row, rather than merely another record that reuses its id.
export interface WorkspaceModelCallReadIntegrity {
  attempt: number;
  captureSha256: string;
  logicalRecordSha256: string;
}

export interface WorkspaceModelCallRetainedRecord {
  modelCallId: string;
  workspaceId: string;
  startedAt: Date;
  logicalRecord: WorkspaceModelCallRecord;
  logicalRecordSha256: string;
  recoveryCopyState: WorkspaceModelCallRecoveryCopyState;
  recoveryCopyKey?: string;
}

export interface WorkspaceModelCallExpiredRecord {
  modelCallId: string;
  workspaceId: string;
  startedAt: Date;
  recoveryCopyKey?: string;
}

export class WorkspaceModelCallIdCollisionError extends Error {
  constructor(modelCallId: string) {
    super(`Workspace model-call id collision: ${modelCallId}`);
    this.name = "WorkspaceModelCallIdCollisionError";
  }
}

// Owns capture transaction, recovery-copy leases, projection coalescing, and retention metadata.
export class WorkspaceModelCallRepository {
  constructor(private readonly pool: Pool) {}

  // Holds a session-scoped 64-bit advisory lock on one dedicated connection across selection, immutable
  // generation/canonical writes performed by the callback, and the subsequent state transition. A lock
  // miss is normal contention, not a projection fault; callers requeue after one second.
  async withWorkspaceProjectionLock<T>(
    workspaceId: string,
    callback: (locked: WorkspaceModelCallProjectionLock) => Promise<T>
  ): Promise<{ acquired: true; value: T } | { acquired: false }> {
    const client = await this.pool.connect();
    const lockName = `workspace-model-call-projection:${workspaceId}`;
    try {
      const result = await client.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired",
        [lockName]
      );
      if (result.rows[0]?.acquired !== true) {
        return { acquired: false };
      }
      try {
        return { acquired: true, value: await callback(new WorkspaceModelCallProjectionLock(client, workspaceId)) };
      } finally {
        await client.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [lockName]);
      }
    } finally {
      client.release();
    }
  }

  // Atomically stores metadata, the complete logical record when within the locked 2 MiB bound, and a
  // coalesced desired epoch. Replaying the same id/content is safe; different content is a permanent fault.
  async capture(input: CaptureWorkspaceModelCallInput): Promise<CaptureWorkspaceModelCallResult> {
    const logicalRecord = materializeCompleteRecordIntegrity(input.logicalRecord);
    const serializedRecord = stableJsonStringify(logicalRecord);
    const recordBytes = Buffer.byteLength(serializedRecord, "utf8");
    const recordSha256 = sha256Hex(serializedRecord);
    const completeRecordRetained = recordBytes <= workspaceModelCallCompleteRecordLimitBytes;
    const captureFailure: WorkspaceModelCallCaptureFailure | undefined = completeRecordRetained
      ? undefined
      : {
          code: "capture_size_limit_exceeded",
          measuredBytes: recordBytes,
          limitBytes: workspaceModelCallCompleteRecordLimitBytes,
          noCompleteRecordRetained: true
        };
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO workspace_model_call_events (
           id, workspace_id, origin, attempt, provider, model_ref, endpoint_path, provider_surface_id,
           prompt_template_id, prompt_version, content_hash, experiment_arm, prompt_contract_id,
           supply_layout_id, response_schema_id, policy_version, started_at, completed_at, duration_ms,
           status, http_status, provider_status, provider_response_id, token_usage, parameters,
           capture_state, capture_failure, capture_sha256, error
         ) VALUES (
           $1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
           $17, $18, $19, $20, $21, $22, $23, $24::jsonb, $25::jsonb, $26, $27::jsonb, $28, $29::jsonb
         ) ON CONFLICT (id) DO NOTHING RETURNING id`,
        eventInsertValues(input.metadata, recordSha256, captureFailure)
      );

      if (inserted.rowCount === 0) {
        const existing = await client.query<{ capture_sha256: string }>(
          "SELECT capture_sha256 FROM workspace_model_call_events WHERE id = $1 FOR UPDATE",
          [input.metadata.modelCallId]
        );
        if (existing.rows[0]?.capture_sha256 !== recordSha256) {
          throw new WorkspaceModelCallIdCollisionError(input.metadata.modelCallId);
        }
        const desiredEpoch = await selectDesiredEpoch(client, input.metadata.workspaceId);
        await client.query("COMMIT");
        return {
          modelCallId: input.metadata.modelCallId,
          disposition: "idempotent",
          desiredEpoch,
          completeRecordRetained,
          recordBytes,
          recordSha256
        };
      }

      if (completeRecordRetained) {
        await client.query(
          `INSERT INTO workspace_model_call_capture_outbox (
             model_call_id, workspace_id, logical_record, logical_record_sha256, logical_record_bytes,
             recovery_copy_state
           ) VALUES ($1, $2, $3::jsonb, $4, $5, 'pending')`,
          [input.metadata.modelCallId, input.metadata.workspaceId, serializedRecord, recordSha256, recordBytes]
        );
      }

      const epoch = await client.query<{ desired_epoch: number }>(
        `INSERT INTO workspace_model_call_projection_jobs (workspace_id, desired_epoch, desired_epoch_snapshot_at, status, next_attempt_at)
         VALUES ($1, 1, now(), 'pending', now())
         ON CONFLICT (workspace_id) DO UPDATE
           SET desired_epoch = workspace_model_call_projection_jobs.desired_epoch + 1,
               desired_epoch_snapshot_at = now(),
               status = 'pending', next_attempt_at = now(), lease_owner = NULL, lease_expires_at = NULL,
               updated_at = now()
         RETURNING desired_epoch`,
        [input.metadata.workspaceId]
      );
      await client.query(
        `INSERT INTO workspace_model_call_projection_states (workspace_id)
         VALUES ($1) ON CONFLICT (workspace_id) DO NOTHING`,
        [input.metadata.workspaceId]
      );
      await client.query("COMMIT");
      return {
        modelCallId: input.metadata.modelCallId,
        disposition: "created",
        desiredEpoch: mustFirst(epoch.rows).desired_epoch,
        completeRecordRetained,
        recordBytes,
        recordSha256
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Claims no more than `limit` recovery-copy rows using a 30-second lease. SKIP LOCKED lets multiple
  // workers make progress without both writing the same immutable object.
  async claimRecoveryCopies(workerId: string, limit = 100): Promise<WorkspaceModelCallRecoveryCopyRow[]> {
    const result = await this.pool.query<RecoveryCopyRowRecord>(
      `WITH candidate AS (
         SELECT model_call_id
           FROM workspace_model_call_capture_outbox
          WHERE recovery_copy_state IN ('pending', 'missing', 'writing')
            AND (next_attempt_at IS NULL OR next_attempt_at <= now())
            AND (lease_expires_at IS NULL OR lease_expires_at <= now())
          ORDER BY created_at ASC, model_call_id ASC
          LIMIT $2
          FOR UPDATE SKIP LOCKED
       )
       UPDATE workspace_model_call_capture_outbox outbox
          SET recovery_copy_state = 'writing', lease_owner = $1,
              lease_expires_at = now() + ($3::int * interval '1 millisecond'),
              attempt_count = outbox.attempt_count + 1, updated_at = now()
         FROM candidate
        WHERE outbox.model_call_id = candidate.model_call_id
       RETURNING outbox.*`,
      [workerId, Math.min(Math.max(limit, 1), 100), workspaceModelCallRecoveryLeaseMs]
    );
    return result.rows.map(mapRecoveryCopyRow);
  }

  // Marks an immutable recovery copy verified and makes metadata reflect payload readiness. It also
  // creates a fresh desired epoch so a canonical record's recovery state can converge.
  async markRecoveryCopyReady(input: { modelCallId: string; workerId: string; recoveryCopyKey: string; sha256: string }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ workspace_id: string }>(
        `UPDATE workspace_model_call_capture_outbox
            SET recovery_copy_state = 'ready', recovery_copy_key = $3, recovery_copy_sha256 = $4,
                lease_owner = NULL, lease_expires_at = NULL, next_attempt_at = NULL, last_error_redacted = NULL,
                updated_at = now()
          WHERE model_call_id = $1 AND lease_owner = $2
        RETURNING workspace_id`,
        [input.modelCallId, input.workerId, input.recoveryCopyKey, input.sha256]
      );
      const row = updated.rows[0];
      if (row !== undefined) {
        await client.query(
          "UPDATE workspace_model_call_events SET capture_state = 'payload_ready', updated_at = now() WHERE id = $1",
          [input.modelCallId]
        );
        await bumpDesiredEpoch(client, row.workspace_id);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Leaves the complete DB record projectable after an object-store failure; retries are visible rather
  // than turning a record into a pointer-only event.
  async markRecoveryCopyMissing(input: { modelCallId: string; workerId: string; redactedError: string; delayMs: number }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ workspace_id: string }>(
        `UPDATE workspace_model_call_capture_outbox
            SET recovery_copy_state = 'missing', lease_owner = NULL, lease_expires_at = NULL,
                next_attempt_at = now() + ($4::int * interval '1 millisecond'), last_error_redacted = $3,
                updated_at = now()
          WHERE model_call_id = $1 AND lease_owner = $2
        RETURNING workspace_id`,
        [input.modelCallId, input.workerId, input.redactedError, input.delayMs]
      );
      const row = updated.rows[0];
      if (row !== undefined) {
        await client.query(
          "UPDATE workspace_model_call_events SET capture_state = 'payload_missing', updated_at = now() WHERE id = $1",
          [input.modelCallId]
        );
        await bumpDesiredEpoch(client, row.workspace_id);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // A different immutable body at the deterministic per-call key is terminal: preserve DB truth and
  // expose payload_missing/collision, but never retry by overwriting another call's recovery object.
  async markRecoveryCopyCollision(input: { modelCallId: string; workerId: string; redactedError: string }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const updated = await client.query<{ workspace_id: string }>(
        `UPDATE workspace_model_call_capture_outbox
            SET recovery_copy_state = 'collision', lease_owner = NULL, lease_expires_at = NULL,
                next_attempt_at = NULL, last_error_redacted = $3, updated_at = now()
          WHERE model_call_id = $1 AND lease_owner = $2
        RETURNING workspace_id`,
        [input.modelCallId, input.workerId, input.redactedError]
      );
      const row = updated.rows[0];
      if (row !== undefined) {
        await client.query(
          "UPDATE workspace_model_call_events SET capture_state = 'payload_missing', updated_at = now() WHERE id = $1",
          [input.modelCallId]
        );
        await bumpDesiredEpoch(client, row.workspace_id);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Claims workspace projection intent independently from the session advisory lock. A lock miss is
  // requeued separately; the job lease prevents a dead worker from holding the row forever.
  //
  // A quiet workspace still needs a new generation when its retention window moves. Capture and
  // recovery mutations already create their own desired epochs, but neither happens merely because
  // wall time crosses the 14-day cutoff. This statement owns that timer-driven transition: it locks
  // one caught-up job row, proves that a complete outbox record is now expired at the supplied clock,
  // and atomically creates exactly one fresh epoch with that clock as its immutable cutoff. A second
  // scheduler (or a capture that wins the race) observes desired > projected and cannot bump again.
  async scheduleDueRetentionProjectionJobs(now: Date, limit = 100): Promise<WorkspaceModelCallProjectionJob[]> {
    const cutoff = new Date(now.getTime() - workspaceModelCallRetentionMs);
    const result = await this.pool.query<ProjectionJobRowRecord>(
      `WITH candidate AS (
         SELECT job.workspace_id
           FROM workspace_model_call_projection_jobs job
           JOIN workspace_model_call_projection_states state ON state.workspace_id = job.workspace_id
          WHERE job.desired_epoch = state.projected_epoch
            AND EXISTS (
              SELECT 1
                FROM workspace_model_call_events event
                JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
               WHERE event.workspace_id = job.workspace_id
                 AND event.started_at < $2
            )
          ORDER BY job.updated_at ASC, job.workspace_id ASC
          LIMIT $3
          FOR UPDATE OF job SKIP LOCKED
       )
       UPDATE workspace_model_call_projection_jobs job
          SET desired_epoch = job.desired_epoch + 1,
              desired_epoch_snapshot_at = $1,
              status = 'pending', attempt_count = 0,
              lease_owner = NULL, lease_expires_at = NULL, next_attempt_at = now(),
              last_error_code = NULL, last_error_redacted = NULL, updated_at = now()
         FROM candidate
        WHERE job.workspace_id = candidate.workspace_id
       RETURNING job.workspace_id, job.desired_epoch, job.desired_epoch_snapshot_at, job.attempt_count`,
      [now, cutoff, Math.min(Math.max(limit, 1), 100)]
    );
    return result.rows.map((row) => ({
      workspaceId: row.workspace_id,
      targetEpoch: row.desired_epoch,
      snapshotAt: row.desired_epoch_snapshot_at,
      attemptCount: row.attempt_count
    }));
  }

  async claimProjectionJobs(workerId: string, limit = 100): Promise<WorkspaceModelCallProjectionJob[]> {
    const result = await this.pool.query<ProjectionJobRowRecord>(
      `WITH candidate AS (
         SELECT job.workspace_id
           FROM workspace_model_call_projection_jobs job
           JOIN workspace_model_call_projection_states state ON state.workspace_id = job.workspace_id
          WHERE job.desired_epoch > state.projected_epoch
            AND job.status IN ('pending', 'retryable')
            AND (job.next_attempt_at IS NULL OR job.next_attempt_at <= now())
            AND (job.lease_expires_at IS NULL OR job.lease_expires_at <= now())
          ORDER BY job.updated_at ASC, job.workspace_id ASC
          LIMIT $2
          FOR UPDATE SKIP LOCKED
       )
       UPDATE workspace_model_call_projection_jobs job
          SET status = 'projecting', lease_owner = $1,
              lease_expires_at = now() + ($3::int * interval '1 millisecond'),
              attempt_count = job.attempt_count + 1, updated_at = now()
         FROM candidate
        WHERE job.workspace_id = candidate.workspace_id
       RETURNING job.workspace_id, job.desired_epoch, job.desired_epoch_snapshot_at, job.attempt_count`,
      [workerId, Math.min(Math.max(limit, 1), 100), workspaceModelCallProjectionLeaseMs]
    );
    return result.rows.map((row) => ({
      workspaceId: row.workspace_id,
      targetEpoch: row.desired_epoch,
      snapshotAt: row.desired_epoch_snapshot_at,
      attemptCount: row.attempt_count
    }));
  }

  // Reads all and only complete records inside the inclusive rolling retention window, ordered so every
  // deterministic snapshot has the same body order independent of insertion timing.
  async listRetainedCompleteRecords(workspaceId: string, now = new Date()): Promise<WorkspaceModelCallRetainedRecord[]> {
    const cutoff = new Date(now.getTime() - workspaceModelCallRetentionMs);
    const result = await this.pool.query<RetainedRecordRow>(
      `SELECT event.id AS model_call_id, event.workspace_id, event.started_at, outbox.logical_record,
              outbox.logical_record_sha256, outbox.recovery_copy_state, outbox.recovery_copy_key
         FROM workspace_model_call_events event
         JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
        WHERE event.workspace_id = $1 AND event.started_at >= $2
        ORDER BY event.started_at ASC, event.id ASC`,
      [workspaceId, cutoff]
    );
    return result.rows.map((row) => ({
      modelCallId: row.model_call_id,
      workspaceId: row.workspace_id,
      startedAt: row.started_at,
      logicalRecord: row.logical_record as WorkspaceModelCallRecord,
      logicalRecordSha256: row.logical_record_sha256,
      recoveryCopyState: row.recovery_copy_state as WorkspaceModelCallRecoveryCopyState,
      ...(row.recovery_copy_key === null ? {} : { recoveryCopyKey: row.recovery_copy_key })
    }));
  }

  async listExpiredCompleteRecords(workspaceId: string, now = new Date()): Promise<WorkspaceModelCallExpiredRecord[]> {
    const cutoff = new Date(now.getTime() - workspaceModelCallRetentionMs);
    const result = await this.pool.query<ExpiredRecordRow>(
      `SELECT event.id AS model_call_id, event.workspace_id, event.started_at, outbox.recovery_copy_key
         FROM workspace_model_call_events event
         JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
        WHERE event.workspace_id = $1 AND event.started_at < $2
        ORDER BY event.started_at ASC, event.id ASC`,
      [workspaceId, cutoff]
    );
    return result.rows.map((row) => ({
      modelCallId: row.model_call_id,
      workspaceId: row.workspace_id,
      startedAt: row.started_at,
      ...(row.recovery_copy_key === null ? {} : { recoveryCopyKey: row.recovery_copy_key })
    }));
  }

  async getProjectionState(workspaceId: string): Promise<WorkspaceModelCallProjectionState | undefined> {
    const result = await this.pool.query<ProjectionStateRow>(
      "SELECT * FROM workspace_model_call_projection_states WHERE workspace_id = $1",
      [workspaceId]
    );
    const row = result.rows[0];
    return row === undefined ? undefined : mapProjectionState(row);
  }

  // Lists the clean-cutover event metadata only. It never joins capture bodies, recovery objects, or
  // a legacy Trace table; the caller must use the canonical snapshot endpoint for effective I/O.
  async listWorkspaceModelCallMetadata(input: ListWorkspaceModelCallMetadataInput): Promise<WorkspaceModelCallMetadataPage> {
    const result = await this.pool.query<WorkspaceModelCallMetadataRow>(
      `SELECT id, workspace_id, origin, provider, model_ref, endpoint_path, provider_surface_id,
              prompt_template_id, prompt_version, content_hash, experiment_arm, prompt_contract_id,
              supply_layout_id, response_schema_id, policy_version, started_at, completed_at, duration_ms,
              status, http_status, provider_status, provider_response_id, capture_state, capture_failure,
              token_usage, parameters, error
         FROM workspace_model_call_events
        WHERE workspace_id = $1
          AND ($2::text IS NULL OR status = $2)
          AND ($3::text IS NULL OR model_ref = $3)
          AND ($4::text IS NULL OR provider_surface_id = $4)
          AND ($5::timestamptz IS NULL OR started_at >= $5)
          AND ($6::timestamptz IS NULL OR started_at <= $6)
          AND ($7::timestamptz IS NULL OR started_at < $7 OR (started_at = $7 AND id < $8))
        ORDER BY started_at DESC, id DESC
        LIMIT $9`,
      [
        input.workspaceId,
        input.status ?? null,
        input.modelRef ?? null,
        input.providerSurfaceId ?? null,
        input.from ?? null,
        input.to ?? null,
        input.cursor?.startedAt ?? null,
        input.cursor?.modelCallId ?? null,
        input.limit + 1
      ]
    );
    const hasMore = result.rows.length > input.limit;
    return {
      modelCalls: result.rows.slice(0, input.limit).map(mapWorkspaceModelCallMetadataRow),
      hasMore
    };
  }

  // Resolves one metadata row within its workspace. The canonical detail service deliberately reads
  // the full record from events.json rather than from the DB/outbox body.
  async getWorkspaceModelCallMetadata(workspaceId: string, modelCallId: string): Promise<WorkspaceModelCallMetadata | undefined> {
    const result = await this.pool.query<WorkspaceModelCallMetadataRow>(
      `SELECT id, workspace_id, origin, provider, model_ref, endpoint_path, provider_surface_id,
              prompt_template_id, prompt_version, content_hash, experiment_arm, prompt_contract_id,
              supply_layout_id, response_schema_id, policy_version, started_at, completed_at, duration_ms,
              status, http_status, provider_status, provider_response_id, capture_state, capture_failure,
              token_usage, parameters, error
         FROM workspace_model_call_events
        WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, modelCallId]
    );
    const row = result.rows[0];
    return row === undefined ? undefined : mapWorkspaceModelCallMetadataRow(row);
  }

  // Resolves the two persisted complete-record checksums without returning a record body. A missing
  // outbox row is intentionally indistinguishable from an unavailable canonical detail: callers must
  // never use this as permission to fall back to a recovery object or a legacy Trace row.
  async getWorkspaceModelCallReadIntegrity(workspaceId: string, modelCallId: string): Promise<WorkspaceModelCallReadIntegrity | undefined> {
    const result = await this.pool.query<WorkspaceModelCallReadIntegrityRow>(
      `SELECT event.attempt, event.capture_sha256, outbox.logical_record_sha256
         FROM workspace_model_call_events event
         JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
        WHERE event.workspace_id = $1 AND event.id = $2`,
      [workspaceId, modelCallId]
    );
    const row = result.rows[0];
    return row === undefined
      ? undefined
      : { attempt: row.attempt, captureSha256: row.capture_sha256, logicalRecordSha256: row.logical_record_sha256 };
  }

  // Reads only projection state/job facts needed to truthfully label canonical-snapshot availability.
  async getProjectionReadState(workspaceId: string): Promise<WorkspaceModelCallProjectionReadState | undefined> {
    const result = await this.pool.query<ProjectionReadStateRow>(
      `SELECT state.*, job.desired_epoch, job.desired_epoch_snapshot_at, job.status AS job_status, job.last_error_code
         FROM workspace_model_call_projection_states state
         JOIN workspace_model_call_projection_jobs job ON job.workspace_id = state.workspace_id
        WHERE state.workspace_id = $1`,
      [workspaceId]
    );
    const row = result.rows[0];
    return row === undefined ? undefined : mapProjectionReadState(row);
  }

  // Returns only lifetime aggregate expiry facts. This is deliberately independent from event metadata:
  // cleanup deletes event/outbox rows and no caller can recover a particular id, hash, body, or object key.
  async getWorkspaceModelCallRetentionAggregate(workspaceId: string): Promise<WorkspaceModelCallRetentionAggregate> {
    const result = await this.pool.query<RetentionAccumulatorRow>(
      `SELECT expired_count, oldest_expired_started_at, newest_expired_started_at, reason
         FROM workspace_model_call_retention_accumulators
        WHERE workspace_id = $1`,
      [workspaceId]
    );
    const row = result.rows[0];
    if (row === undefined || row.expired_count === 0) {
      return { reason: null, unavailableCount: 0 };
    }
    return {
      reason: "retention_expired",
      unavailableCount: row.expired_count,
      ...(row.oldest_expired_started_at === null || row.newest_expired_started_at === null
        ? {}
        : {
            range: {
              oldestStartedAt: row.oldest_expired_started_at.toISOString(),
              newestStartedAt: row.newest_expired_started_at.toISOString()
            }
          })
    };
  }

  // Commits the snapshot generation only after its immutable generation object and canonical pointer both
  // succeeded. A later desired epoch remains pending because the update compares the claimed target only.
  async markProjectionSucceeded(input: {
    workspaceId: string;
    workerId: string;
    targetEpoch: number;
    canonicalSha256: string;
    canonicalBytes: number;
    availabilityState: string;
    availabilityDetail: Record<string, unknown>;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE workspace_model_call_projection_states
            SET projected_epoch = GREATEST(projected_epoch, $2), generation = $2,
                canonical_sha256 = $3, canonical_bytes = $4, availability_state = $5,
                availability_detail = $6::jsonb, last_projected_at = now(), updated_at = now()
          WHERE workspace_id = $1`,
        [input.workspaceId, input.targetEpoch, input.canonicalSha256, input.canonicalBytes, input.availabilityState, JSON.stringify(input.availabilityDetail)]
      );
      await client.query(
        `UPDATE workspace_model_call_projection_jobs
            SET status = CASE WHEN desired_epoch > $3 THEN 'pending' ELSE 'pending' END,
                lease_owner = NULL, lease_expires_at = NULL, next_attempt_at = CASE WHEN desired_epoch > $3 THEN now() ELSE NULL END,
                last_error_code = NULL, last_error_redacted = NULL, updated_at = now()
          WHERE workspace_id = $1 AND lease_owner = $2`,
        [input.workspaceId, input.workerId, input.targetEpoch]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async requeueProjection(input: {
    workspaceId: string;
    workerId: string;
    errorCode: string;
    redactedError: string;
    delayMs: number;
    terminal?: boolean;
    availabilityDetail?: Record<string, unknown>;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE workspace_model_call_projection_jobs
            SET status = $3, lease_owner = NULL, lease_expires_at = NULL,
                next_attempt_at = CASE WHEN $3 = 'failed' THEN NULL ELSE now() + ($6::int * interval '1 millisecond') END,
                last_error_code = $4, last_error_redacted = $5, updated_at = now()
          WHERE workspace_id = $1 AND lease_owner = $2`,
        [input.workspaceId, input.workerId, input.terminal === true ? "failed" : "retryable", input.errorCode, input.redactedError, input.delayMs]
      );
      if (input.availabilityDetail !== undefined) {
        await client.query(
          `UPDATE workspace_model_call_projection_states
              SET availability_state = $2, availability_detail = $3::jsonb, updated_at = now()
            WHERE workspace_id = $1`,
          [input.workspaceId, input.errorCode, JSON.stringify(input.availabilityDetail)]
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Deletes expired event bodies only after the caller has published a canonical snapshot that exposes the
  // retention gap and has deleted the recovery objects. The accumulator is body-free by construction.
  async finalizeRetentionCleanup(workspaceId: string, records: readonly WorkspaceModelCallExpiredRecord[]): Promise<void> {
    if (records.length === 0) {
      return;
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO workspace_model_call_retention_accumulators (
           workspace_id, expired_count, oldest_expired_started_at, newest_expired_started_at, reason
         ) VALUES ($1, $2, $3, $4, 'retention_expired')
         ON CONFLICT (workspace_id) DO UPDATE
           SET expired_count = workspace_model_call_retention_accumulators.expired_count + EXCLUDED.expired_count,
               oldest_expired_started_at = LEAST(workspace_model_call_retention_accumulators.oldest_expired_started_at, EXCLUDED.oldest_expired_started_at),
               newest_expired_started_at = GREATEST(workspace_model_call_retention_accumulators.newest_expired_started_at, EXCLUDED.newest_expired_started_at),
               updated_at = now()`,
        [workspaceId, records.length, records[0]?.startedAt, records.at(-1)?.startedAt]
      );
      await client.query("DELETE FROM workspace_model_call_events WHERE workspace_id = $1 AND id = ANY($2::text[])", [
        workspaceId,
        records.map((record) => record.modelCallId)
      ]);
      // The canonical generation still contains the range it just announced, but API list availability
      // becomes lifetime-accumulator authority once metadata/outbox rows are gone. Removing this transient
      // projection detail avoids adding the same range twice on later reads.
      await client.query(
        `UPDATE workspace_model_call_projection_states
            SET availability_detail = availability_detail - 'retention', updated_at = now()
          WHERE workspace_id = $1`,
        [workspaceId]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // A delete after publication is deliberately retried, not swallowed: the canonical snapshot already
  // exposes retention unavailability, while this durable state makes the pending cleanup observable and
  // advances a fresh coalesced epoch for a later projector pass.
  async markRetentionCleanupFailed(input: {
    workspaceId: string;
    redactedError: string;
    delayMs: number;
    availabilityDetail: Record<string, unknown>;
  }): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE workspace_model_call_projection_jobs
            SET desired_epoch = desired_epoch + 1, status = 'retryable',
                desired_epoch_snapshot_at = now(),
                next_attempt_at = now() + ($2::int * interval '1 millisecond'),
                lease_owner = NULL, lease_expires_at = NULL,
                last_error_code = 'retention_cleanup_failed', last_error_redacted = $3,
                updated_at = now()
          WHERE workspace_id = $1`,
        [input.workspaceId, input.delayMs, input.redactedError]
      );
      await client.query(
        `UPDATE workspace_model_call_projection_states
            SET availability_state = 'retention_cleanup_failed', availability_detail = $2::jsonb,
                updated_at = now()
          WHERE workspace_id = $1`,
        [input.workspaceId, JSON.stringify(input.availabilityDetail)]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

// Query facade intentionally bound to the single advisory-lock connection. It exposes only the projector
// operations that must not interleave with another writer for this workspace.
export class WorkspaceModelCallProjectionLock {
  constructor(
    private readonly client: PoolClient,
    readonly workspaceId: string
  ) {}

  async listRetainedCompleteRecords(now = new Date()): Promise<WorkspaceModelCallRetainedRecord[]> {
    const cutoff = new Date(now.getTime() - workspaceModelCallRetentionMs);
    const result = await this.client.query<RetainedRecordRow>(
      `SELECT event.id AS model_call_id, event.workspace_id, event.started_at, outbox.logical_record,
              outbox.logical_record_sha256, outbox.recovery_copy_state, outbox.recovery_copy_key
         FROM workspace_model_call_events event
         JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
        WHERE event.workspace_id = $1 AND event.started_at >= $2
        ORDER BY event.started_at ASC, event.id ASC`,
      [this.workspaceId, cutoff]
    );
    return result.rows.map(mapRetainedRecordRow);
  }

  async listExpiredCompleteRecords(now = new Date()): Promise<WorkspaceModelCallExpiredRecord[]> {
    const cutoff = new Date(now.getTime() - workspaceModelCallRetentionMs);
    const result = await this.client.query<ExpiredRecordRow>(
      `SELECT event.id AS model_call_id, event.workspace_id, event.started_at, outbox.recovery_copy_key
         FROM workspace_model_call_events event
         JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
        WHERE event.workspace_id = $1 AND event.started_at < $2
        ORDER BY event.started_at ASC, event.id ASC`,
      [this.workspaceId, cutoff]
    );
    return result.rows.map(mapExpiredRecordRow);
  }

  async getProjectionState(): Promise<WorkspaceModelCallProjectionState | undefined> {
    const result = await this.client.query<ProjectionStateRow>(
      "SELECT * FROM workspace_model_call_projection_states WHERE workspace_id = $1",
      [this.workspaceId]
    );
    const row = result.rows[0];
    return row === undefined ? undefined : mapProjectionState(row);
  }

  async markSucceeded(input: {
    workerId: string;
    targetEpoch: number;
    canonicalSha256: string;
    canonicalBytes: number;
    availabilityState: string;
    availabilityDetail: Record<string, unknown>;
  }): Promise<void> {
    await this.client.query("BEGIN");
    try {
      await this.client.query(
        `UPDATE workspace_model_call_projection_states
            SET projected_epoch = GREATEST(projected_epoch, $2), generation = $2,
                canonical_sha256 = $3, canonical_bytes = $4, availability_state = $5,
                availability_detail = $6::jsonb, last_projected_at = now(), updated_at = now()
          WHERE workspace_id = $1`,
        [this.workspaceId, input.targetEpoch, input.canonicalSha256, input.canonicalBytes, input.availabilityState, JSON.stringify(input.availabilityDetail)]
      );
      await this.client.query(
        `UPDATE workspace_model_call_projection_jobs
            SET status = 'pending', lease_owner = NULL, lease_expires_at = NULL,
                next_attempt_at = CASE WHEN desired_epoch > $3 THEN now() ELSE NULL END,
                last_error_code = NULL, last_error_redacted = NULL, updated_at = now()
          WHERE workspace_id = $1 AND lease_owner = $2`,
        [this.workspaceId, input.workerId, input.targetEpoch]
      );
      await this.client.query("COMMIT");
    } catch (error) {
      await this.client.query("ROLLBACK");
      throw error;
    }
  }

  async requeue(input: {
    workerId: string;
    errorCode: string;
    redactedError: string;
    delayMs: number;
    terminal?: boolean;
    availabilityDetail?: Record<string, unknown>;
  }): Promise<void> {
    await this.client.query("BEGIN");
    try {
      const status = input.terminal === true ? "failed" : "retryable";
      await this.client.query(
        `UPDATE workspace_model_call_projection_jobs
            SET status = $3, lease_owner = NULL, lease_expires_at = NULL,
                next_attempt_at = CASE WHEN $3 = 'failed' THEN NULL ELSE now() + ($6::int * interval '1 millisecond') END,
                last_error_code = $4, last_error_redacted = $5, updated_at = now()
          WHERE workspace_id = $1 AND lease_owner = $2`,
        [this.workspaceId, input.workerId, status, input.errorCode, input.redactedError, input.delayMs]
      );
      if (input.availabilityDetail !== undefined) {
        await this.client.query(
          `UPDATE workspace_model_call_projection_states
              SET availability_state = $2, availability_detail = $3::jsonb, updated_at = now()
            WHERE workspace_id = $1`,
          [this.workspaceId, input.errorCode, JSON.stringify(input.availabilityDetail)]
        );
      }
      await this.client.query("COMMIT");
    } catch (error) {
      await this.client.query("ROLLBACK");
      throw error;
    }
  }
}

function eventInsertValues(
  metadata: WorkspaceModelCallMetadata,
  captureSha256: string,
  captureFailure: WorkspaceModelCallCaptureFailure | undefined
): unknown[] {
  return [
    metadata.modelCallId,
    metadata.workspaceId,
    JSON.stringify(metadata.origin),
    metadata.origin.attempt ?? 1,
    metadata.provider,
    metadata.modelRef,
    metadata.endpointPath,
    metadata.providerSurfaceId,
    metadata.promptTemplateId,
    metadata.promptVersion,
    metadata.contentHash,
    metadata.experimentArm,
    metadata.promptContractId,
    metadata.supplyLayoutId,
    metadata.responseSchemaId,
    metadata.policyVersion,
    metadata.startedAt,
    metadata.completedAt,
    metadata.durationMs,
    metadata.status,
    metadata.httpStatus ?? null,
    metadata.providerStatus ?? null,
    metadata.providerResponseId ?? null,
    metadata.tokenUsage === undefined ? null : JSON.stringify(metadata.tokenUsage),
    JSON.stringify(metadata.parameters),
    captureFailure === undefined ? "payload_pending" : "capture_size_limit_exceeded",
    captureFailure === undefined ? null : JSON.stringify(captureFailure),
    captureSha256,
    metadata.error === undefined ? null : JSON.stringify(metadata.error)
  ];
}

async function bumpDesiredEpoch(client: { query: Pool["query"] }, workspaceId: string): Promise<void> {
  await client.query(
    `UPDATE workspace_model_call_projection_jobs
        SET desired_epoch = desired_epoch + 1, status = 'pending', next_attempt_at = now(),
            desired_epoch_snapshot_at = now(),
            lease_owner = NULL, lease_expires_at = NULL, updated_at = now()
      WHERE workspace_id = $1`,
    [workspaceId]
  );
}

async function selectDesiredEpoch(client: { query: Pool["query"] }, workspaceId: string): Promise<number> {
  const result = await client.query<{ desired_epoch: number }>(
    "SELECT desired_epoch FROM workspace_model_call_projection_jobs WHERE workspace_id = $1",
    [workspaceId]
  );
  return result.rows[0]?.desired_epoch ?? 0;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

// The final JSON cannot contain a hash of itself. `completeRecordSha256` is therefore the hash of the
// deterministic record preimage with this field blank. Canonical projection may advance recovery-copy
// state, so readers normalize it back to `pending` before reconstructing the exact capture-time bytes.
export function normalizeWorkspaceModelCallRecordCapturePreimage(
  record: WorkspaceModelCallRecord
): WorkspaceModelCallRecord {
  return {
    ...record,
    capture: {
      ...record.capture,
      completeRecordSha256: "",
      recoveryCopy: { state: "pending" }
    }
  };
}

export interface WorkspaceModelCallRecordIntegrity {
  preimage: WorkspaceModelCallRecord;
  materializedRecord: WorkspaceModelCallRecord;
  embeddedPreimageSha256: string;
  logicalRecordSha256: string;
}

// One DB-owned implementation is shared by capture and canonical reads. This prevents an API reader
// from trusting a self-declared checksum or drifting from the stable JSON bytes persisted at capture.
export function computeWorkspaceModelCallRecordIntegrity(
  record: WorkspaceModelCallRecord
): WorkspaceModelCallRecordIntegrity {
  const preimage = normalizeWorkspaceModelCallRecordCapturePreimage(record);
  const embeddedPreimageSha256 = `sha256:${sha256Hex(stableJsonStringify(preimage))}`;
  const materializedRecord: WorkspaceModelCallRecord = {
    ...preimage,
    capture: {
      ...preimage.capture,
      completeRecordSha256: embeddedPreimageSha256
    }
  };
  return {
    preimage,
    materializedRecord,
    embeddedPreimageSha256,
    logicalRecordSha256: sha256Hex(stableJsonStringify(materializedRecord))
  };
}

export function materializeCompleteRecordIntegrity(record: WorkspaceModelCallRecord): WorkspaceModelCallRecord {
  return computeWorkspaceModelCallRecordIntegrity(record).materializedRecord;
}

// Stable object-key order makes same id/content idempotency and generation checksum retries deterministic.
export function stableJsonStringify(value: unknown): string {
  return JSON.stringify(normalizeForStableJson(value));
}

function normalizeForStableJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : normalizeForStableJson(item)));
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, normalizeForStableJson(item)])
    );
  }
  return value;
}

function mustFirst<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) {
    throw new Error("Expected a repository query to return one row");
  }
  return row;
}

interface RecoveryCopyRowRecord {
  model_call_id: string;
  workspace_id: string;
  logical_record: unknown;
  logical_record_sha256: string;
  logical_record_bytes: number;
  recovery_copy_state: WorkspaceModelCallRecoveryCopyState;
  attempt_count: number;
}

function mapRecoveryCopyRow(row: RecoveryCopyRowRecord): WorkspaceModelCallRecoveryCopyRow {
  return {
    modelCallId: row.model_call_id,
    workspaceId: row.workspace_id,
    logicalRecord: row.logical_record as WorkspaceModelCallRecord,
    logicalRecordSha256: row.logical_record_sha256,
    logicalRecordBytes: row.logical_record_bytes,
    recoveryCopyState: row.recovery_copy_state,
    attemptCount: row.attempt_count
  };
}

interface ProjectionJobRowRecord {
  workspace_id: string;
  desired_epoch: number;
  desired_epoch_snapshot_at: Date;
  attempt_count: number;
}

interface RetainedRecordRow {
  model_call_id: string;
  workspace_id: string;
  started_at: Date;
  logical_record: unknown;
  logical_record_sha256: string;
  recovery_copy_state: string;
  recovery_copy_key: string | null;
}

interface ExpiredRecordRow {
  model_call_id: string;
  workspace_id: string;
  started_at: Date;
  recovery_copy_key: string | null;
}

interface ProjectionStateRow {
  workspace_id: string;
  projected_epoch: number;
  generation: number;
  canonical_sha256: string | null;
  canonical_bytes: number | null;
  availability_state: string;
  availability_detail: Record<string, unknown>;
  last_projected_at: Date | null;
}

interface ProjectionReadStateRow extends ProjectionStateRow {
  desired_epoch: number;
  desired_epoch_snapshot_at: Date;
  job_status: WorkspaceModelCallProjectionJobStatus;
  last_error_code: string | null;
}

interface RetentionAccumulatorRow {
  expired_count: number;
  oldest_expired_started_at: Date | null;
  newest_expired_started_at: Date | null;
  reason: string;
}

interface WorkspaceModelCallMetadataRow {
  id: string;
  workspace_id: string;
  origin: unknown;
  provider: string;
  model_ref: string;
  endpoint_path: string;
  provider_surface_id: string;
  prompt_template_id: string;
  prompt_version: string;
  content_hash: string;
  experiment_arm: string;
  prompt_contract_id: string;
  supply_layout_id: string;
  response_schema_id: string;
  policy_version: string;
  started_at: Date;
  completed_at: Date;
  duration_ms: number;
  status: "succeeded" | "failed";
  http_status: number | null;
  provider_status: string | null;
  provider_response_id: string | null;
  capture_state: WorkspaceModelCallMetadata["captureState"];
  capture_failure: unknown | null;
  token_usage: unknown | null;
  parameters: unknown;
  error: unknown | null;
}

interface WorkspaceModelCallReadIntegrityRow {
  attempt: number;
  capture_sha256: string;
  logical_record_sha256: string;
}

function mapProjectionState(row: ProjectionStateRow): WorkspaceModelCallProjectionState {
  return {
    workspaceId: row.workspace_id,
    projectedEpoch: row.projected_epoch,
    generation: row.generation,
    ...(row.canonical_sha256 === null ? {} : { canonicalSha256: row.canonical_sha256 }),
    ...(row.canonical_bytes === null ? {} : { canonicalBytes: row.canonical_bytes }),
    availabilityState: row.availability_state,
    availabilityDetail: row.availability_detail,
    ...(row.last_projected_at === null ? {} : { lastProjectedAt: row.last_projected_at })
  };
}

function mapProjectionReadState(row: ProjectionReadStateRow): WorkspaceModelCallProjectionReadState {
  return {
    ...mapProjectionState(row),
    desiredEpoch: row.desired_epoch,
    desiredEpochSnapshotAt: row.desired_epoch_snapshot_at,
    jobStatus: row.job_status,
    ...(row.last_error_code === null ? {} : { lastErrorCode: row.last_error_code })
  };
}

function mapWorkspaceModelCallMetadataRow(row: WorkspaceModelCallMetadataRow): WorkspaceModelCallMetadata {
  return {
    modelCallId: row.id,
    workspaceId: row.workspace_id,
    origin: row.origin as WorkspaceModelCallMetadata["origin"],
    provider: row.provider,
    modelRef: row.model_ref,
    endpointPath: row.endpoint_path,
    providerSurfaceId: row.provider_surface_id,
    promptTemplateId: row.prompt_template_id,
    promptVersion: row.prompt_version,
    contentHash: row.content_hash,
    experimentArm: row.experiment_arm,
    promptContractId: row.prompt_contract_id,
    supplyLayoutId: row.supply_layout_id,
    responseSchemaId: row.response_schema_id,
    policyVersion: row.policy_version,
    startedAt: row.started_at.toISOString(),
    completedAt: row.completed_at.toISOString(),
    durationMs: row.duration_ms,
    status: row.status,
    ...(row.http_status === null ? {} : { httpStatus: row.http_status }),
    ...(row.provider_status === null ? {} : { providerStatus: row.provider_status }),
    ...(row.provider_response_id === null ? {} : { providerResponseId: row.provider_response_id }),
    captureState: row.capture_state,
    ...(row.capture_failure === null ? {} : { captureFailure: row.capture_failure as WorkspaceModelCallMetadata["captureFailure"] }),
    ...(row.token_usage === null ? {} : { tokenUsage: row.token_usage as WorkspaceModelCallMetadata["tokenUsage"] }),
    parameters: row.parameters as WorkspaceModelCallMetadata["parameters"],
    ...(row.error === null ? {} : { error: row.error as WorkspaceModelCallMetadata["error"] })
  };
}

function mapRetainedRecordRow(row: RetainedRecordRow): WorkspaceModelCallRetainedRecord {
  return {
    modelCallId: row.model_call_id,
    workspaceId: row.workspace_id,
    startedAt: row.started_at,
    logicalRecord: row.logical_record as WorkspaceModelCallRecord,
    logicalRecordSha256: row.logical_record_sha256,
    recoveryCopyState: row.recovery_copy_state as WorkspaceModelCallRecoveryCopyState,
    ...(row.recovery_copy_key === null ? {} : { recoveryCopyKey: row.recovery_copy_key })
  };
}

function mapExpiredRecordRow(row: ExpiredRecordRow): WorkspaceModelCallExpiredRecord {
  return {
    modelCallId: row.model_call_id,
    workspaceId: row.workspace_id,
    startedAt: row.started_at,
    ...(row.recovery_copy_key === null ? {} : { recoveryCopyKey: row.recovery_copy_key })
  };
}
