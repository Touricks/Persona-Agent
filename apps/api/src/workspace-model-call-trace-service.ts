// Clean-cutover, workspace-wide Trace read service. Metadata comes from the ADR-022 event table;
// effective input/output comes only from the current canonical events.json snapshot.
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import {
  workspaceModelCallDetailResponseSchema,
  workspaceModelCallListResponseSchema,
  workspaceModelCallRecordSchema,
  workspaceModelCallSnapshotSchema,
  type WorkspaceModelCallAvailability,
  type WorkspaceModelCallDetailResponse,
  type WorkspaceModelCallListResponse,
  type WorkspaceModelCallMetadata,
  type WorkspaceModelCallRetentionAvailability
} from "@persona-memory/contracts";
import {
  computeWorkspaceModelCallRecordIntegrity,
  createModelCallRedactor,
  WorkspaceModelCallRepository,
  type WorkspaceModelCallProjectionReadState,
  type WorkspaceModelCallRetentionAggregate
} from "@persona-memory/db";
import { isArtifactNotFoundError, type ArtifactStore } from "@persona-memory/object-store";
import { ApiError } from "./errors";

const defaultPageSize = 50;
const maxPageSize = 100;
const staleAfterMs = 60_000;
const failedAfterMs = 15 * 60_000;

export interface WorkspaceModelCallTraceServiceDependencies {
  artifactStore: ArtifactStore;
  repository: WorkspaceModelCallRepository;
  env?: Record<string, string | undefined>;
}

export interface ListWorkspaceModelCallsInput {
  workspaceId: string;
  limit?: number;
  cursor?: string;
  status?: WorkspaceModelCallMetadata["status"];
  modelRef?: string;
  providerSurfaceId?: string;
  from?: Date;
  to?: Date;
}

interface NormalizedTraceListFilters {
  status: WorkspaceModelCallMetadata["status"] | null;
  modelRef: string | null;
  providerSurfaceId: string | null;
  from: string | null;
  to: string | null;
}

// Owns the new model-only Trace read surface. This service must never depend on the legacy mixed-audit
// repository, Chat model-call refs, provider_traces, recovery-copy keys, or old Trace API responses.
export class WorkspaceModelCallTraceService {
  private readonly redact: (value: unknown) => unknown;

  constructor(private readonly dependencies: WorkspaceModelCallTraceServiceDependencies) {
    // Rebuild the configured-secret needles at response time. Runtime configuration can learn a new
    // secret after an older event was persisted; a long-lived API service must still scrub it.
    this.redact = (value) => createModelCallRedactor(this.dependencies.env)(value);
  }

  async listWorkspaceModelCalls(input: ListWorkspaceModelCallsInput): Promise<WorkspaceModelCallListResponse> {
    const limit = normalizeLimit(input.limit);
    const filters = normalizeFilters(input);
    const cursor = parseCursor(input.cursor, filters);
    const [page, projection, retention] = await Promise.all([
      this.dependencies.repository.listWorkspaceModelCallMetadata({
        workspaceId: input.workspaceId,
        limit,
        ...(filters.status === null ? {} : { status: filters.status }),
        ...(filters.modelRef === null ? {} : { modelRef: filters.modelRef }),
        ...(filters.providerSurfaceId === null ? {} : { providerSurfaceId: filters.providerSurfaceId }),
        ...(filters.from === null ? {} : { from: new Date(filters.from) }),
        ...(filters.to === null ? {} : { to: new Date(filters.to) }),
        ...(cursor === undefined ? {} : { cursor })
      }),
      this.dependencies.repository.getProjectionReadState(input.workspaceId),
      this.dependencies.repository.getWorkspaceModelCallRetentionAggregate(input.workspaceId)
    ]);
    const last = page.modelCalls.at(-1);
    return this.parseListResponse({
      modelCalls: page.modelCalls,
      ...(page.hasMore && last !== undefined ? { nextCursor: encodeCursor(last, filters) } : {}),
      availability: availabilityForProjection(projection, retention)
    });
  }

  async getWorkspaceModelCall(workspaceId: string, modelCallId: string): Promise<WorkspaceModelCallDetailResponse> {
    const [metadata, projection, retention, integrity] = await Promise.all([
      this.dependencies.repository.getWorkspaceModelCallMetadata(workspaceId, modelCallId),
      this.dependencies.repository.getProjectionReadState(workspaceId),
      this.dependencies.repository.getWorkspaceModelCallRetentionAggregate(workspaceId),
      this.dependencies.repository.getWorkspaceModelCallReadIntegrity(workspaceId, modelCallId)
    ]);
    if (metadata === undefined) {
      // Metadata is removed during retention cleanup. The aggregate deliberately has no per-record
      // identity, so an expired id and a made-up id are indistinguishable and receive this same 404.
      throw new ApiError(
        404,
        "WORKSPACE_MODEL_CALL_NOT_FOUND",
        "Workspace model call was not found.",
        undefined,
        this.redact({ traceAvailability: availabilityForProjection(projection, retention) }) as Record<string, unknown>
      );
    }
    if (metadata.captureState === "capture_size_limit_exceeded") {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCapture(metadata, "capture_size_limit_exceeded", retention)
      });
    }

    const projectionAvailability = availabilityForProjection(projection, retention);
    if (projectionAvailability.state !== "current" && projectionAvailability.state !== "warning") {
      return this.parseDetailResponse({ modelCall: metadata, availability: projectionAvailability });
    }

    let snapshot: ReturnType<typeof workspaceModelCallSnapshotSchema.parse>;
    let rawSnapshot: unknown;
    let canonicalBytes: Buffer;
    try {
      const object = await this.dependencies.artifactStore.get(buildWorkspaceModelCallCanonicalKey(workspaceId));
      // Compute the checksum from the exact bytes that were read. ArtifactStore reference metadata is
      // not authority for a detail response: a stale or substituted canonical object must be detected
      // before any effective input/output is exposed.
      canonicalBytes = Buffer.from(object.body);
      rawSnapshot = JSON.parse(canonicalBytes.toString("utf8"));
    } catch (error) {
      if (isArtifactNotFoundError(error)) {
        return this.parseDetailResponse({
          modelCall: metadata,
          availability: unavailableCanonical("canonical_snapshot_missing", retention)
        });
      }
      // A non-JSON canonical object is an invalid snapshot, not permission to expose a recovery copy.
      if (error instanceof SyntaxError) {
        return this.parseDetailResponse({
          modelCall: metadata,
          availability: unavailableCanonical("canonical_snapshot_invalid", retention)
        });
      }
      throw new ApiError(502, "TRACE_CANONICAL_SNAPSHOT_READ_FAILED", "Canonical Trace snapshot could not be read.");
    }
    try {
      snapshot = workspaceModelCallSnapshotSchema.parse(rawSnapshot);
    } catch {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCanonical("canonical_snapshot_invalid", retention)
      });
    }
    if (snapshot.workspaceId !== workspaceId) {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCanonical("canonical_snapshot_scope_mismatch", retention)
      });
    }
    const projectionMismatch = canonicalSnapshotProjectionMismatch(snapshot, canonicalBytes, projection);
    if (projectionMismatch !== undefined) {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCanonical(projectionMismatch, retention)
      });
    }
    const record = snapshot.events.find((event) => event.modelCallId === modelCallId);
    if (record === undefined) {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCanonical("canonical_snapshot_record_unavailable", retention)
      });
    }
    if (record.workspaceId !== workspaceId || record.modelCallId !== metadata.modelCallId) {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCanonical("canonical_snapshot_record_mismatch", retention)
      });
    }
    if (!canonicalRecordMatchesDbIdentity(record, metadata, integrity)) {
      return this.parseDetailResponse({
        modelCall: metadata,
        availability: unavailableCanonical("canonical_snapshot_record_identity_mismatch", retention)
      });
    }

    // Capture redaction happens before persistence. Repeat it here before response serialization so a
    // newly discovered configured secret cannot be exposed through an older canonical snapshot.
    return this.parseDetailResponse({
      modelCall: metadata,
      record,
      availability: availabilityForProjection(projection, retention)
    });
  }

  private parseListResponse(value: unknown): WorkspaceModelCallListResponse {
    return workspaceModelCallListResponseSchema.parse(this.redact(value));
  }

  private parseDetailResponse(value: unknown): WorkspaceModelCallDetailResponse {
    return workspaceModelCallDetailResponseSchema.parse(this.redact(value));
  }
}

function buildWorkspaceModelCallCanonicalKey(workspaceId: string): string {
  return `${workspaceId}/trace/events.json`;
}

function normalizeLimit(limit: number | undefined): number {
  return Math.min(Math.max(limit ?? defaultPageSize, 1), maxPageSize);
}

function availabilityForProjection(
  projection: WorkspaceModelCallProjectionReadState | undefined,
  retention: WorkspaceModelCallRetentionAggregate,
  now = new Date()
): WorkspaceModelCallAvailability {
  const effectiveRetention = mergeRetentionAggregate(retention, retentionPublishedButNotCleaned(projection));
  const withRetention = (availability: WorkspaceModelCallAvailability): WorkspaceModelCallAvailability => ({
    ...availability,
    detail: {
      ...(availability.detail ?? {}),
      retention: effectiveRetention
    }
  });
  if (projection === undefined) {
    // No captured calls have created a projection row. A metadata list can honestly be empty/current;
    // a detail never reaches this branch without a metadata row, so it will report snapshot missing.
    return withRetention({ state: "current" });
  }
  if (projection.desiredEpoch > projection.projectedEpoch) {
    const elapsedMs = Math.max(0, now.getTime() - projection.desiredEpochSnapshotAt.getTime());
    const terminalFault = projection.jobStatus === "failed" || isTerminalProjectionFault(projection.lastErrorCode);
    const state = terminalFault || elapsedMs >= failedAfterMs ? "failed" : elapsedMs >= staleAfterMs ? "stale" : "pending";
    return withRetention({
      state,
      ...(projection.lastErrorCode === undefined ? {} : { code: projection.lastErrorCode })
    });
  }
  if (projection.availabilityState === "current") {
    return withRetention({ state: "current" });
  }
  if (projection.availabilityState === "warning") {
    // Capacity warning keeps the last complete canonical snapshot readable. It remains a distinct
    // availability state so the Trace consumer cannot silently present a near-limit snapshot as current.
    const { code: _snapshotCode, snapshotState: _snapshotState, ...warningDetail } = projection.availabilityDetail;
    return withRetention({
      state: "warning",
      code: "trace_snapshot_capacity_warning",
      detail: warningDetail
    });
  }
  if (projection.availabilityState === "pending") {
    return withRetention({ state: "pending", detail: projection.availabilityDetail });
  }
  return withRetention({
    state: projection.availabilityState.includes("failed") || projection.availabilityState.includes("capacity") ? "failed" : "unavailable",
    code: projection.availabilityState,
    ...(Object.keys(projection.availabilityDetail).length === 0 ? {} : { detail: projection.availabilityDetail })
  });
}

function unavailableCapture(
  metadata: WorkspaceModelCallMetadata,
  code: string,
  retention: WorkspaceModelCallRetentionAvailability
): WorkspaceModelCallAvailability {
  return {
    state: "unavailable",
    code,
    detail: {
      ...(metadata.captureFailure ?? {}),
      retention
    }
  };
}

function unavailableCanonical(code: string, retention: WorkspaceModelCallRetentionAvailability): WorkspaceModelCallAvailability {
  return { state: "unavailable", code, detail: { retention } };
}

type CanonicalSnapshotProjectionMismatchCode =
  | "canonical_snapshot_projection_identity_missing"
  | "canonical_snapshot_generation_mismatch"
  | "canonical_snapshot_checksum_mismatch"
  | "canonical_snapshot_projection_detail_mismatch";

function canonicalSnapshotProjectionMismatch(
  snapshot: ReturnType<typeof workspaceModelCallSnapshotSchema.parse>,
  body: Buffer,
  projection: WorkspaceModelCallProjectionReadState | undefined
): CanonicalSnapshotProjectionMismatchCode | undefined {
  if (projection === undefined || projection.canonicalSha256 === undefined || projection.canonicalBytes === undefined) {
    return "canonical_snapshot_projection_identity_missing";
  }
  if (
    projection.desiredEpoch !== projection.projectedEpoch
    || projection.projectedEpoch !== projection.generation
    || snapshot.generation !== projection.generation
    || new Date(snapshot.updatedAt).getTime() !== projection.desiredEpochSnapshotAt.getTime()
  ) {
    return "canonical_snapshot_generation_mismatch";
  }
  if (projection.canonicalBytes !== body.byteLength || projection.canonicalSha256 !== sha256Hex(body)) {
    return "canonical_snapshot_checksum_mismatch";
  }
  if (!sameJson(snapshot.availability, projection.availabilityDetail)) {
    return "canonical_snapshot_projection_detail_mismatch";
  }
  if (projection.availabilityState === "current") {
    return snapshot.availability.snapshotState === "current"
      ? undefined
      : "canonical_snapshot_projection_detail_mismatch";
  }
  if (projection.availabilityState === "warning") {
    return snapshot.availability.code === "trace_snapshot_capacity_warning"
      ? undefined
      : "canonical_snapshot_projection_detail_mismatch";
  }
  return "canonical_snapshot_projection_detail_mismatch";
}

function canonicalRecordMatchesDbIdentity(
  record: ReturnType<typeof workspaceModelCallRecordSchema.parse>,
  metadata: WorkspaceModelCallMetadata,
  integrity: { attempt: number; captureSha256: string; logicalRecordSha256: string } | undefined
): boolean {
  // Recovery state is intentionally dynamic in the canonical projection. Reconstruct the exact
  // capture-time preimage/body instead of trusting the checksum label carried by that projection.
  if (integrity === undefined || integrity.captureSha256 !== integrity.logicalRecordSha256) {
    return false;
  }
  const recomputed = computeWorkspaceModelCallRecordIntegrity(record);
  if (
    record.capture.completeRecordSha256 !== recomputed.embeddedPreimageSha256
    || recomputed.logicalRecordSha256 !== integrity.captureSha256
    || recomputed.logicalRecordSha256 !== integrity.logicalRecordSha256
    || (record.origin.attempt ?? 1) !== integrity.attempt
  ) {
    return false;
  }
  return sameJson(immutableMetadataIdentity(record), immutableMetadataIdentity(metadata));
}

function immutableMetadataIdentity(value: WorkspaceModelCallMetadata | ReturnType<typeof workspaceModelCallRecordSchema.parse>): Record<string, unknown> {
  return {
    modelCallId: value.modelCallId,
    workspaceId: value.workspaceId,
    origin: value.origin,
    provider: value.provider,
    modelRef: value.modelRef,
    endpointPath: value.endpointPath,
    providerSurfaceId: value.providerSurfaceId,
    promptTemplateId: value.promptTemplateId,
    promptVersion: value.promptVersion,
    contentHash: value.contentHash,
    experimentArm: value.experimentArm,
    promptContractId: value.promptContractId,
    supplyLayoutId: value.supplyLayoutId,
    responseSchemaId: value.responseSchemaId,
    policyVersion: value.policyVersion,
    startedAt: value.startedAt,
    completedAt: value.completedAt,
    durationMs: value.durationMs,
    status: value.status,
    ...(value.httpStatus === undefined ? {} : { httpStatus: value.httpStatus }),
    ...(value.providerStatus === undefined ? {} : { providerStatus: value.providerStatus }),
    ...(value.providerResponseId === undefined ? {} : { providerResponseId: value.providerResponseId }),
    ...(value.tokenUsage === undefined ? {} : { tokenUsage: value.tokenUsage }),
    parameters: value.parameters,
    ...(value.error === undefined ? {} : { error: value.error })
  };
}

function sameJson(left: unknown, right: unknown): boolean {
  return stableJson(left) === stableJson(right);
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256Hex(value: Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function encodeCursor(metadata: WorkspaceModelCallMetadata, filters: NormalizedTraceListFilters): string {
  return Buffer.from(JSON.stringify({ version: 1, startedAt: metadata.startedAt, modelCallId: metadata.modelCallId, filters }), "utf8").toString("base64url");
}

function parseCursor(cursor: string | undefined, filters: NormalizedTraceListFilters): { startedAt: Date; modelCallId: string } | undefined {
  if (cursor === undefined) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      version?: unknown;
      startedAt?: unknown;
      modelCallId?: unknown;
      filters?: unknown;
    };
    if (parsed.version !== 1 || typeof parsed.startedAt !== "string" || typeof parsed.modelCallId !== "string" || parsed.modelCallId.length === 0) {
      throw new Error("invalid cursor shape");
    }
    const startedAt = new Date(parsed.startedAt);
    if (Number.isNaN(startedAt.getTime())) {
      throw new Error("invalid cursor timestamp");
    }
    if (!sameFilters(parsed.filters, filters)) {
      throw new ApiError(400, "TRACE_CURSOR_FILTER_MISMATCH", "Trace cursor filters do not match the request.");
    }
    return { startedAt, modelCallId: parsed.modelCallId };
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(400, "TRACE_CURSOR_INVALID", "Trace cursor is invalid.");
  }
}

function normalizeFilters(input: ListWorkspaceModelCallsInput): NormalizedTraceListFilters {
  const from = normalizeDate(input.from, "from");
  const to = normalizeDate(input.to, "to");
  if (from !== null && to !== null && from > to) {
    throw new ApiError(400, "API_VALIDATION_ERROR", "from must be earlier than or equal to to");
  }
  return {
    status: input.status ?? null,
    modelRef: input.modelRef ?? null,
    providerSurfaceId: input.providerSurfaceId ?? null,
    from,
    to
  };
}

function normalizeDate(value: Date | undefined, name: string): string | null {
  if (value === undefined) {
    return null;
  }
  if (Number.isNaN(value.getTime())) {
    throw new ApiError(400, "API_VALIDATION_ERROR", `${name} must be an ISO-8601 timestamp`);
  }
  return value.toISOString();
}

function sameFilters(value: unknown, expected: NormalizedTraceListFilters): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Partial<NormalizedTraceListFilters>;
  return candidate.status === expected.status
    && candidate.modelRef === expected.modelRef
    && candidate.providerSurfaceId === expected.providerSurfaceId
    && candidate.from === expected.from
    && candidate.to === expected.to;
}

function isTerminalProjectionFault(code: string | undefined): boolean {
  return code === "immutable_generation_collision" || code === "snapshot_capacity_exceeded";
}

function retentionPublishedButNotCleaned(
  projection: WorkspaceModelCallProjectionReadState | undefined
): WorkspaceModelCallRetentionAvailability | undefined {
  const candidate = projection?.availabilityDetail.retention;
  if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
    return undefined;
  }
  const value = candidate as Record<string, unknown>;
  const unavailableCount = value.unavailableCount;
  const reason = value.reason;
  if (typeof unavailableCount !== "number" || !Number.isInteger(unavailableCount) || unavailableCount <= 0 || reason !== "retention_expired") {
    return undefined;
  }
  const range = value.range;
  if (range === null || typeof range !== "object" || Array.isArray(range)) {
    return { reason: "retention_expired", unavailableCount };
  }
  const rangeValue = range as Record<string, unknown>;
  if (typeof rangeValue.oldestStartedAt !== "string" || typeof rangeValue.newestStartedAt !== "string") {
    return { reason: "retention_expired", unavailableCount };
  }
  return {
    reason: "retention_expired",
    unavailableCount,
    range: { oldestStartedAt: rangeValue.oldestStartedAt, newestStartedAt: rangeValue.newestStartedAt }
  };
}

function mergeRetentionAggregate(
  accumulated: WorkspaceModelCallRetentionAvailability,
  published: WorkspaceModelCallRetentionAvailability | undefined
): WorkspaceModelCallRetentionAvailability {
  if (published === undefined || published.unavailableCount === 0) {
    return accumulated;
  }
  if (accumulated.unavailableCount === 0) {
    return published;
  }
  const range = mergeRetentionRanges(accumulated.range, published.range);
  return {
    reason: "retention_expired",
    unavailableCount: accumulated.unavailableCount + published.unavailableCount,
    ...(range === undefined ? {} : { range })
  };
}

function mergeRetentionRanges(
  left: WorkspaceModelCallRetentionAvailability["range"],
  right: WorkspaceModelCallRetentionAvailability["range"]
): WorkspaceModelCallRetentionAvailability["range"] | undefined {
  if (left === undefined) {
    return right;
  }
  if (right === undefined) {
    return left;
  }
  return {
    oldestStartedAt: left.oldestStartedAt <= right.oldestStartedAt ? left.oldestStartedAt : right.oldestStartedAt,
    newestStartedAt: left.newestStartedAt >= right.newestStartedAt ? left.newestStartedAt : right.newestStartedAt
  };
}
