// Repository for Profile Build run creation, queue outbox intent, and worker skeleton state.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  profileBuildWorkerUnavailableErrorCode,
  profileBuildRunLeaseExpiredErrorCode,
  profileBuildRunSchema,
  profileBuildCandidateDetailResponseSchema,
  profileBuildSectionStatusMapSchema,
  profileBuildSectionStatusSchema,
  profileBuildSectionStepName,
  profileBuildStepSchema,
  profileSectionSchema,
  providerTraceSchema,
  restorePersonaHeadResultSchema,
  retentionCleanupResultSchema,
  savePersonaVersionResultSchema,
  startProfileBuildResponseSchema,
  workflowToolCallSchema,
  type PersonaDocument,
  type PersonaHead,
  type PersonaVersionCommit,
  type HeadMovementAudit,
  type CandidateObservation,
  type ProfileBuildRun,
  type ProfileBuildCandidateDetailResponse,
  type ProfileBuildSectionStatus,
  type ProfileBuildSectionStatusMap,
  type ProfileBuildStep,
  type ProfileCandidateEvidenceView,
  type ProfileCandidateObservationView,
  type ProfileCandidateRejectionReason,
  type ProfileDomainCandidateSummary,
  type ProfileExtractionSignalSet,
  type ProfilePatchSignal,
  type ProviderTrace,
  type ProviderTraceParseStatus,
  type ProfileSection,
  type RestorePersonaHeadRequest,
  type RestorePersonaHeadResult,
  type RetentionCleanupResult,
  type SavePersonaVersionRequest,
  type SavePersonaVersionResult,
  type StartProfileBuildRequest,
  type StartProfileBuildResponse,
  type WorkflowToolCall,
  type WorkflowToolKind
} from "@persona-memory/contracts";
import { startProfileBuildTaskSchema } from "@persona-memory/contracts/queue";
import {
  buildVerificationContext,
  normalizeForMatch,
  verifyCandidateObservation,
  type CandidateEvidenceInsert,
  type CandidateVerificationDecision,
  type ProfileExtractionCanonicalMessage,
  type ProfileExtractionSpeakerBinding,
  type ProfileExtractionTargetRole,
  type RejectedPointerMeta,
  type VerificationContext
} from "./profile-build-verification";
import { buildPersonaDocumentHash, insertPersonaProfileBlocks, stableStringify } from "./persona-document-write";

// Deterministic five-section order shared by every per-section extraction/verify path. Mirrors
// profileSectionSchema so the section steps, DB stats, and Architecture 05 §3 decision table all
// iterate the same domains in the same order.
const profileSectionOrder = profileSectionSchema.options as readonly ProfileSection[];

const discardedCanonicalMessageText = "[discarded after successful merge]";

export type ProfileBuildRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "SOURCE_DOCUMENT_NOT_READY"
  | "SPEAKER_BINDING_INCOMPLETE"
  | "ROLE_CLASS_MISMATCH"
  | "PROFILE_BUILD_RUN_NOT_FOUND"
  | "PROFILE_BUILD_RUN_NOT_READY"
  | "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT"
  | "PROFILE_BUILD_RUN_ALREADY_TERMINAL"
  | "DOCUMENT_SCOPE_MISMATCH"
  | "PERSONA_COMMIT_NOT_FOUND";

export interface StartProfileBuildInput extends StartProfileBuildRequest {
  workspaceId: string;
  profileBuildRunId?: string;
}

export interface MarkProfileBuildRunFailedInput {
  workspaceId: string;
  profileBuildRunId: string;
  failureCode: string;
}

export interface MarkProfileBuildStartedInput {
  workspaceId: string;
  profileBuildRunId: string;
  // Worker-supplied running lease (task 086): the queued->running UPDATE stamps
  // lease_expires_at = now() + leaseTtlMs (default 180000) and lease_owner. Optional so non-worker
  // callers (tests, legacy paths) still transition without a caller-supplied owner.
  leaseTtlMs?: number;
  leaseOwner?: string;
}

export interface MarkProfileBuildStartedResult {
  run: ProfileBuildRun;
  steps: ProfileBuildStep[];
  workflowToolCalls: WorkflowToolCall[];
  // Set when markProfileBuildStarted was called against an already-terminal run (task 086 terminal-skip):
  // no started step / skeleton toolcall is written and the worker returns skippedReason downstream.
  alreadyTerminal?: true;
}

// One run expired by the queued/lease watchdog, returned so the API sweeper/log surface can report it.
export interface ExpiredProfileBuildRun {
  id: string;
  workspaceId: string;
  previousStatus: "queued" | "running";
  failureCode: string;
}

export interface ExpireStalledProfileBuildRunsInput {
  // Q1/Q2 queued timeout threshold in milliseconds (caller-injected; this package never reads env).
  queuedTimeoutMs: number;
  // Q2 heartbeat freshness window in milliseconds.
  heartbeatFreshnessMs: number;
  // Fallback timeout for legacy running runs with a NULL lease (default 30 minutes).
  legacyRunningTimeoutMs?: number;
}

export interface RenewProfileBuildRunLeaseInput {
  workspaceId: string;
  profileBuildRunId: string;
  leaseTtlMs: number;
  leaseOwner: string;
}

export interface GetProfileBuildSectionStatusViewInput {
  workspaceId: string;
  profileBuildRunId: string;
}

// Read-only per-section extraction outcome for Profile Preview badges (B6b): the finalized status map
// persisted on result_summary.sectionStatuses plus the worker-redacted noEvidenceReason recorded on each
// empty_no_evidence section step. Both optional so a run without per-section outcomes (legacy or in-flight)
// yields an empty view instead of throwing.
export interface ProfileBuildSectionStatusView {
  sectionStatuses?: ProfileBuildSectionStatusMap;
  noEvidenceReasons?: Partial<Record<ProfileSection, string>>;
}

export interface ProfileMergeCounterpartCandidate {
  labels: string[];
  roleId: string;
}

export interface PreparedProfileExtractionInput {
  run: ProfileBuildRun;
  requestHash: string;
  messages: ProfileExtractionCanonicalMessage[];
  speakerBindings: ProfileExtractionSpeakerBinding[];
  targetRoles: ProfileExtractionTargetRole[];
}

export interface RecordProfileExtractionTraceInput {
  workspaceId: string;
  profileBuildRunId: string;
  providerSurfaceId: string;
  promptTemplateId: string;
  jsonSchemaId: string;
  policyVersion: string;
  requestHash: string;
  redactedRequest: Record<string, unknown>;
  parseStatus: ProviderTraceParseStatus;
  redactedResponse?: Record<string, unknown>;
  rejectionReason?: string;
  modelRef?: string;
  tokenUsage?: Record<string, unknown>;
  latencyMs?: number;
  signalCount?: number;
  warningCount?: number;
}

export interface RecordProfileExtractionTraceResult {
  providerTrace: ProviderTrace;
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

export interface VerifyProfileExtractionCandidatesInput {
  workspaceId: string;
  profileBuildRunId: string;
  signalSet: ProfileExtractionSignalSet;
  providerTraceId?: string;
}

export interface VerifyProfileExtractionCandidatesResult {
  candidateDetail: ProfileBuildCandidateDetailResponse;
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

export interface GetProfileBuildStepInput {
  workspaceId: string;
  profileBuildRunId: string;
  stepName: string;
}

export interface MarkProfileBuildMergePendingInput {
  workspaceId: string;
  profileBuildRunId: string;
  reason: string;
}

export interface MarkProfileBuildMergePendingResult {
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

export interface GetProfileMergeInputInput {
  workspaceId: string;
  profileBuildRunId: string;
  targetRoleId: string;
}

export interface ProfileMergeTargetInput {
  acceptedObservations: ProfileCandidateObservationView[];
  counterpartCandidates: ProfileMergeCounterpartCandidate[];
  previousDocument?: PersonaDocument;
  rejectedObservationCount: number;
  run: ProfileBuildRun;
  targetRoleId: string;
  totalObservationCount: number;
}

export interface MarkProfileBuildMergeSucceededInput {
  changedSections: ProfileSection[];
  documentCandidateHash?: string;
  mergeSummary: Record<string, unknown>;
  profileBuildRunId: string;
  targetRoleId: string;
  verifiedObservationCount: number;
  warnings: string[];
  workspaceId: string;
}

export interface MarkProfileBuildMergeSucceededResult {
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

export interface RecordProfileMergeProviderTraceInput {
  workspaceId: string;
  profileBuildRunId: string;
  targetRoleId: string;
  providerSurfaceId: string;
  promptTemplateId: string;
  jsonSchemaId: string;
  policyVersion: string;
  requestHash: string;
  redactedRequest: Record<string, unknown>;
  parseStatus: ProviderTraceParseStatus;
  redactedResponse?: Record<string, unknown>;
  rejectionReason?: string;
  modelRef?: string;
  tokenUsage?: Record<string, unknown>;
  latencyMs?: number;
}

export interface RecordProfileMergeProviderTraceResult {
  providerTrace: ProviderTrace;
}

export interface CompleteProfileBuildNoDeltaInput {
  profileBuildRunId: string;
  reason: string;
  resultSummary: Record<string, unknown>;
  targetRoleId: string;
  workspaceId: string;
}

export interface CompleteProfileBuildNoDeltaResult {
  run: ProfileBuildRun;
}

// 092 R6: savePersonaVersion input widened with an internal finalize toggle. When finalizeRunStatus is
// false the version/head/blocks/trace rows are still written per target, but the run terminal-status write
// is deferred to the orchestrator's post-loop aggregate (finalizeProfileBuildRunCompleted /
// completeProfileBuildNoDelta) so a multi-target run stays running until every target is saved. It is not
// part of the persisted contract, so it lives on the repository input type rather than the wire schema.
export interface SavePersonaVersionInput extends SavePersonaVersionRequest {
  finalizeRunStatus?: boolean;
}

// 092 R6 aggregate terminal write: finalizes a run as completed once at least one target produced a real
// commit. Kept distinct from completeProfileBuildNoDelta (which also writes the skipped save trace); here
// the save trace was already written succeeded per target, so this only advances the run status.
export interface FinalizeProfileBuildRunCompletedInput {
  workspaceId: string;
  profileBuildRunId: string;
  resultSummary: Record<string, unknown>;
}

export interface FinalizeProfileBuildRunCompletedResult {
  run: ProfileBuildRun;
}

export interface FinalizeProfileBuildTraceInput {
  profileBuildRunId: string;
  summary: Record<string, unknown>;
  workspaceId: string;
  // B3+: per-section extraction outcomes drive the Architecture 05 §3 terminal-state decision table.
  // When provided, they are persisted into resultSummary and may upgrade the run to completed_partial
  // (any failed_* section while role_profile succeeded) or, defensively, to failed (role_profile failed).
  sectionStatuses?: ProfileBuildSectionStatusMap;
}

export interface FinalizeProfileBuildTraceResult {
  run: ProfileBuildRun;
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

// One provider trace to persist alongside a per-section extraction result (optional; fixed/langchain
// runtimes attach the underlying call). The section identifier lives inside the redacted request/response
// JSONB (no schema column added) so multi-call per-section traces stay attributable in Trace Console.
export interface RecordProfileSectionProviderTraceInput {
  providerSurfaceId: string;
  promptTemplateId: string;
  jsonSchemaId: string;
  policyVersion: string;
  requestHash: string;
  redactedRequest: Record<string, unknown>;
  parseStatus: ProviderTraceParseStatus;
  redactedResponse?: Record<string, unknown>;
  rejectionReason?: string;
  modelRef?: string;
  tokenUsage?: Record<string, unknown>;
  latencyMs?: number;
}

// One append-only workflow tool-call row for a per-section extraction loop. Unlike the skeleton
// upsert (`profile-build:{runId}:{toolName}`, overwrite-on-conflict), these use the append key form
// `profile-build:{runId}:{section}:{seq}:{toolName}` with ON CONFLICT DO NOTHING so a loop can record
// multiple ordered calls of the same tool name and replay stays a no-op.
export interface ProfileSectionExtractionToolCallInput {
  seq: number;
  toolName: string;
  toolKind: WorkflowToolKind;
  status: ProfileBuildStep["status"];
  outputSummary: Record<string, unknown>;
  inputSummary?: Record<string, unknown>;
}

export interface RecordProfileSectionExtractionResultInput {
  workspaceId: string;
  profileBuildRunId: string;
  section: ProfileSection;
  sectionStatus: ProfileBuildSectionStatus;
  observationCount?: number;
  warningCount?: number;
  // Caller has already run the deterministic redaction guard (verbatim source quotes replaced) before
  // handing the reason to persistence; only present for empty_no_evidence sections.
  noEvidenceReason?: string;
  agentRunSummary?: Record<string, unknown>;
  errorSummary?: Record<string, unknown>;
  providerTrace?: RecordProfileSectionProviderTraceInput;
  toolCalls?: ProfileSectionExtractionToolCallInput[];
}

export interface RecordProfileSectionExtractionResultResult {
  step: ProfileBuildStep;
  workflowToolCalls: WorkflowToolCall[];
  providerTrace?: ProviderTrace;
}

export interface VerifyProfileSectionCandidatesInput {
  workspaceId: string;
  profileBuildRunId: string;
  section: ProfileSection;
  signalSet: ProfileExtractionSignalSet;
  providerTraceId?: string;
}

export interface VerifyProfileSectionCandidatesResult {
  section: ProfileSection;
  acceptedCount: number;
  rejectedCount: number;
  warningCount: number;
  candidateDetail: ProfileBuildCandidateDetailResponse;
}

export interface MarkVerifyCandidateSignalsSucceededInput {
  workspaceId: string;
  profileBuildRunId: string;
  summary: Record<string, unknown>;
}

export interface MarkVerifyCandidateSignalsSucceededResult {
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

// Writes the aggregate `extract_profile_patch` rollup step and tool call terminal after every section is
// terminal (B4+). `summary` is merged into outputSummary alongside the recomputed sectionStatuses.
export interface MarkSectionExtractionRollupCompletedInput {
  workspaceId: string;
  profileBuildRunId: string;
  summary?: Record<string, unknown>;
}

export interface MarkSectionExtractionRollupCompletedResult {
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

// Marks retention cleanup skipped when a run carries a failed_* section (Architecture 06 §7); `reason`
// is a short human-readable justification recorded on the step/tool-call outputSummary.
export interface MarkRetentionCleanupSkippedInput {
  workspaceId: string;
  profileBuildRunId: string;
  reason: string;
}

export interface MarkRetentionCleanupSkippedResult {
  step: ProfileBuildStep;
  workflowToolCall: WorkflowToolCall;
}

interface Queryable {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

interface ProfileBuildRunRow {
  id: string;
  workspaceId: string;
  sourceDocumentIds: unknown;
  targetRoleIds: unknown;
  contextRoleIds: unknown;
  otherRoleIds: unknown;
  status: ProfileBuildRun["status"];
  policyVersion: string;
  promptVersion: string;
  modelRef: string | null;
  resultSummary: unknown;
  warnings: unknown;
  createdAt: Date;
  updatedAt: Date;
}

interface ProfileBuildStepRow {
  id: string;
  workspaceId: string;
  profileBuildRunId: string;
  stepName: string;
  status: ProfileBuildStep["status"];
  inputRef: unknown;
  outputSummary: unknown;
  errorSummary: unknown | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
}

interface WorkflowToolCallRow {
  id: string;
  workspaceId: string;
  profileBuildRunId: string | null;
  toolName: string;
  toolKind: WorkflowToolKind;
  inputSummary: unknown;
  outputSummary: unknown;
  status: ProfileBuildStep["status"];
  idempotencyKey: string;
  createdAt: Date;
}

interface ProviderTraceRow {
  id: string;
  workspaceId: string;
  profileBuildRunId: string | null;
  providerSurfaceId: string;
  promptTemplateId: string;
  jsonSchemaId: string;
  policyVersion: string;
  modelRef: string | null;
  requestHash: string;
  redactedRequest: unknown;
  redactedResponse: unknown | null;
  parseStatus: ProviderTraceParseStatus;
  rejectionReason: string | null;
  tokenUsage: unknown | null;
  latencyMs: number | null;
  createdAt: Date;
}

interface EvidenceRefRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  canonicalMessageId: string | null;
  sourceMessageId: string;
  speakerRoleId: string | null;
  quote: string;
  quoteMatchStatus: "exact" | "normalized" | "failed";
  createdAt: Date;
}

interface ObservationRecordRow {
  id: string;
  workspaceId: string;
  profileBuildRunId: string | null;
  targetRoleId: string | null;
  section: string;
  claim: string;
  evidenceRefIds: unknown;
  scope: unknown;
  validationStatus: "validated" | "rejected";
  rejectionReason: string | null;
  createdAt: Date;
}

interface PersonaVersionCommitRow {
  id: string;
  workspaceId: string;
  targetRoleId: string;
  commitNumber: number;
  parentCommitId: string | null;
  trigger: "conversation_profile_merge";
  sourceManifestHash: string;
  profileDocumentHash: string;
  createdAt: Date;
}

interface PersonaDocumentRow {
  workspaceId: string;
  targetRoleId: string;
  personaCommitId: string;
  roleProfile: unknown;
  dialogueStyleProfile: unknown;
  decisionActionProfile: unknown;
  relationshipMemories: unknown;
  topicMemories: unknown;
}

interface PersonaHeadRow {
  workspaceId: string;
  targetRoleId: string;
  activeCommitId: string | null;
  updatedAt: Date;
}

interface HeadMovementAuditRow {
  id: string;
  workspaceId: string;
  targetRoleId: string;
  fromCommitId: string | null;
  toCommitId: string;
  reason: "restore" | "profile_merge_finalize" | "admin_repair";
  requestedBy: "user" | "system" | "admin";
  createdAt: Date;
}

interface ProfileBuildOutboxRow {
  id: string;
  queueName: "profile-build";
  jobName: "start_profile_build";
  jobId: string;
}

export class ProfileBuildRepositoryError extends Error {
  readonly code: ProfileBuildRepositoryErrorCode;

  // Creates a typed profile build repository error for API and worker mapping.
  constructor(code: ProfileBuildRepositoryErrorCode, message: string) {
    super(message);
    this.name = "ProfileBuildRepositoryError";
    this.code = code;
  }
}

export class ProfileBuildRepository {
  private readonly pool: Pool;

  // Creates a profile build repository over a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Starts a queued profile build run and durable outbox intent in one transaction.
  async startProfileBuild(input: StartProfileBuildInput): Promise<StartProfileBuildResponse> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await validateProfileBuildReadiness(client, input);
      const run = await insertQueuedProfileBuildRun(client, input);
      const steps = await insertInitialProfileBuildSteps(client, run);
      const outbox = await insertProfileBuildOutbox(client, run);
      await client.query("COMMIT");

      return startProfileBuildResponseSchema.parse({ run, steps, outbox });
    } catch (error) {
      await client.query("ROLLBACK");
      // Convert a lost single-flight race (partial unique index 23505) into the friendly typed code,
      // matching the transaction-local SELECT pre-check. Any other error passes through unchanged.
      throw await mapSingleFlightUniqueViolation(error, this.pool, input.workspaceId);
    } finally {
      client.release();
    }
  }

  // Marks a queued build run running and writes idempotent skeleton trace rows. A queue redelivery of
  // an already-terminal run (worker restart consuming a stale Redis job / stalled-job reinjection) is
  // skipped: no started step or skeleton toolcall is written and alreadyTerminal is returned so the
  // handler short-circuits instead of writing state onto a failed/cancelled run (task 086 D5).
  async markProfileBuildStarted(input: MarkProfileBuildStartedInput): Promise<MarkProfileBuildStartedResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const outcome = await markRunRunning(client, input);
      if (outcome.alreadyTerminal) {
        await client.query("COMMIT");
        return { run: outcome.run, steps: [], workflowToolCalls: [], alreadyTerminal: true };
      }
      await upsertStartedStep(client, outcome.run);
      const workflowToolCalls = await upsertWorkflowToolCallSkeleton(client, outcome.run);
      const steps = await listProfileBuildSteps(client, outcome.run.id);
      await client.query("COMMIT");

      return { run: outcome.run, steps, workflowToolCalls };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Reconciles stalled runs in one transaction (task 086 D2/D3): Q1 atomically claims the undelivered
  // outbox rows of timed-out queued runs (failed_final) and fails only those runs; Q2 fails timed-out
  // queued runs uncovered by a fresh worker heartbeat and terminates any still-pending outbox; the lease
  // sweep fails running runs whose lease expired (or a legacy NULL-lease run past legacyRunningTimeoutMs).
  // Every failed run's queued/running steps are placed into the markProfileBuildRunFailed shape. Thresholds
  // are always caller-injected (this package never reads env). Returns every reclaimed run for the caller
  // sweeper's structured log.
  async expireStalledProfileBuildRuns(input: ExpireStalledProfileBuildRunsInput): Promise<ExpiredProfileBuildRun[]> {
    const legacyRunningTimeoutMs = input.legacyRunningTimeoutMs ?? 1_800_000;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Q1: fail only queued runs whose undelivered outbox row we atomically claim this transaction, so a
      // publisher already advancing the row (publishing/sent => worker present) hands the run back to the
      // normal chain instead of being killed here.
      const q1RunIds = await claimUndeliveredProfileBuildOutbox(client, input.queuedTimeoutMs);
      const q1Failed = await failQueuedRunsByIds(client, q1RunIds);
      // Q2: fail timed-out queued runs with no fresh heartbeat (outbox already delivered / job lost with the
      // worker), then terminate any of their still-pending outbox rows (delivered `sent` rows are untouched).
      const q2Failed = await failQueuedRunsWithoutFreshHeartbeat(client, input.queuedTimeoutMs, input.heartbeatFreshnessMs);
      await terminatePendingProfileBuildOutbox(
        client,
        q2Failed.map((run) => run.id)
      );
      const leaseFailed = await failRunningRunsWithExpiredLease(client, legacyRunningTimeoutMs);

      const workerUnavailableRunIds = [...q1Failed, ...q2Failed].map((run) => run.id);
      await failProfileBuildStepsForRuns(client, workerUnavailableRunIds, profileBuildWorkerUnavailableErrorCode);
      await failProfileBuildStepsForRuns(
        client,
        leaseFailed.map((run) => run.id),
        profileBuildRunLeaseExpiredErrorCode
      );
      await client.query("COMMIT");

      return [
        ...q1Failed.map((run) => ({ ...run, previousStatus: "queued" as const, failureCode: profileBuildWorkerUnavailableErrorCode })),
        ...q2Failed.map((run) => ({ ...run, previousStatus: "queued" as const, failureCode: profileBuildWorkerUnavailableErrorCode })),
        ...leaseFailed.map((run) => ({ ...run, previousStatus: "running" as const, failureCode: profileBuildRunLeaseExpiredErrorCode }))
      ];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Renews a running run's worker lease (task 086 D3). Returns "renewed" when the run is still running and
  // owned, or "lost" when the sweeper (or a terminal transition) already moved the run off running — the
  // worker then stops its renewal timer while the terminal-write guard keeps final correctness.
  async renewProfileBuildRunLease(input: RenewProfileBuildRunLeaseInput): Promise<"renewed" | "lost"> {
    const result = await this.pool.query(
      `UPDATE profile_build_runs
          SET lease_expires_at = now() + ($3::double precision * interval '1 millisecond'),
              lease_owner = $4,
              updated_at = now()
        WHERE workspace_id = $1 AND id = $2 AND status = 'running'`,
      [input.workspaceId, input.profileBuildRunId, input.leaseTtlMs, input.leaseOwner]
    );

    return (result.rowCount ?? 0) > 0 ? "renewed" : "lost";
  }

  // Prepares canonical messages and role context for the provider-backed extraction tool.
  async prepareProfileExtractionInput(input: MarkProfileBuildStartedInput): Promise<PreparedProfileExtractionInput> {
    const client = await this.pool.connect();
    try {
      const run = await getProfileBuildRun(client, input);
      if (run.status !== "running") {
        throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_READY", `Profile build run '${input.profileBuildRunId}' is not running.`);
      }
      const messages = await listExtractionMessages(client, run);
      if (messages.length === 0) {
        throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_READY", `Profile build run '${input.profileBuildRunId}' has no canonical messages.`);
      }
      const speakerBindings = await listExtractionSpeakerBindings(client, run);
      const targetRoles = await listExtractionTargetRoles(client, run);
      const requestHash = buildExtractionRequestHash(run, messages, speakerBindings, targetRoles);

      return { run, requestHash, messages, speakerBindings, targetRoles };
    } finally {
      client.release();
    }
  }

  // Records provider extraction trace plus deterministic step and workflow toolcall state.
  async recordProfileExtractionTrace(input: RecordProfileExtractionTraceInput): Promise<RecordProfileExtractionTraceResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      const providerTrace = await insertProviderTrace(client, input);
      const stepStatus = mapProviderParseStatusToStepStatus(input.parseStatus);
      const outputSummary = {
        providerTraceId: providerTrace.id,
        signalCount: input.signalCount ?? 0,
        warningCount: input.warningCount ?? 0,
        parseStatus: input.parseStatus
      };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "extract_profile_patch"),
        run,
        stepName: "extract_profile_patch",
        status: stepStatus,
        inputRef: {
          providerSurfaceId: input.providerSurfaceId,
          promptTemplateId: input.promptTemplateId,
          jsonSchemaId: input.jsonSchemaId,
          requestHash: input.requestHash
        },
        outputSummary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "extract_profile_patch",
        toolKind: "extract",
        status: stepStatus,
        outputSummary
      });
      await client.query("COMMIT");

      return { providerTrace, step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Verifies parsed provider candidates into durable backend-owned candidate read-model rows.
  async verifyProfileExtractionCandidates(input: VerifyProfileExtractionCandidatesInput): Promise<VerifyProfileExtractionCandidatesResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      if (run.status !== "running") {
        throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_READY", `Profile build run '${input.profileBuildRunId}' is not running.`);
      }
      const messages = await listExtractionMessages(client, run);
      const speakerBindings = await listExtractionSpeakerBindings(client, run);
      const targetRoles = await listExtractionTargetRoles(client, run);
      const result = await verifyCandidateSignals(client, {
        run,
        signalSet: input.signalSet,
        messages,
        speakerBindings,
        targetRoles,
        ...(input.providerTraceId === undefined ? {} : { providerTraceId: input.providerTraceId })
      });
      const candidateDetail = await listProfileBuildCandidateDetail(client, run.workspaceId, run.id);
      const outputSummary = {
        totalCount: candidateDetail.summaries.reduce((total, summary) => total + summary.totalCount, 0),
        acceptedCount: candidateDetail.summaries.reduce((total, summary) => total + summary.acceptedCount, 0),
        rejectedCount: candidateDetail.summaries.reduce((total, summary) => total + summary.rejectedCount, 0),
        warningCount: result.warningCount
      };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "verify_candidate_signals"),
        run,
        stepName: "verify_candidate_signals",
        status: "succeeded",
        inputRef: {
          profileBuildRunId: run.id,
          providerTraceId: input.providerTraceId ?? null,
          signalCount: input.signalSet.signals.length
        },
        outputSummary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "verify_candidate_signals",
        toolKind: "trace",
        status: "succeeded",
        outputSummary
      });
      await client.query("COMMIT");

      return { candidateDetail, step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Idempotently creates the five per-section `extract_profile_patch:{section}` steps in queued state
  // (B3+). Create-if-absent (ON CONFLICT DO NOTHING) so a redelivery that re-runs this never resets a
  // section that has already progressed to running/terminal — the section is the minimal replay unit.
  // The aggregate `extract_profile_patch` rollup step from the skeleton is left untouched.
  async ensureSectionExtractionSteps(input: MarkProfileBuildStartedInput): Promise<ProfileBuildStep[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      const steps: ProfileBuildStep[] = [];
      for (const section of profileSectionOrder) {
        steps.push(await insertSectionExtractionStepIfAbsent(client, run, section));
      }
      await client.query("COMMIT");

      return steps;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Records one per-section extraction result in a single transaction (B3+): an optional per-section
  // provider trace (section tag lives inside the redacted request/response JSONB), the section step
  // terminal state, and append-only workflow tool-call rows. Replay-safe: the step terminal write is a
  // deterministic-id upsert and the tool-call rows use ON CONFLICT DO NOTHING on the append key, so a
  // redelivery of an already-recorded section is a no-op.
  async recordProfileSectionExtractionResult(
    input: RecordProfileSectionExtractionResultInput
  ): Promise<RecordProfileSectionExtractionResultResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      const providerTrace =
        input.providerTrace === undefined
          ? undefined
          : await insertProviderTrace(client, {
              workspaceId: run.workspaceId,
              profileBuildRunId: run.id,
              providerSurfaceId: input.providerTrace.providerSurfaceId,
              promptTemplateId: input.providerTrace.promptTemplateId,
              jsonSchemaId: input.providerTrace.jsonSchemaId,
              policyVersion: input.providerTrace.policyVersion,
              requestHash: input.providerTrace.requestHash,
              redactedRequest: { ...input.providerTrace.redactedRequest, section: input.section, stepName: profileBuildSectionStepName(input.section) },
              parseStatus: input.providerTrace.parseStatus,
              ...(input.providerTrace.redactedResponse === undefined
                ? {}
                : { redactedResponse: { ...input.providerTrace.redactedResponse, section: input.section } }),
              ...(input.providerTrace.rejectionReason === undefined ? {} : { rejectionReason: input.providerTrace.rejectionReason }),
              ...(input.providerTrace.modelRef === undefined ? {} : { modelRef: input.providerTrace.modelRef }),
              ...(input.providerTrace.tokenUsage === undefined ? {} : { tokenUsage: input.providerTrace.tokenUsage }),
              ...(input.providerTrace.latencyMs === undefined ? {} : { latencyMs: input.providerTrace.latencyMs })
            });
      const stepStatus = isSucceededSectionStatus(input.sectionStatus) ? "succeeded" : "failed";
      const outputSummary = {
        sectionStatus: input.sectionStatus,
        ...(input.observationCount === undefined ? {} : { observationCount: input.observationCount }),
        ...(input.warningCount === undefined ? {} : { warningCount: input.warningCount }),
        ...(input.noEvidenceReason === undefined ? {} : { noEvidenceReason: input.noEvidenceReason }),
        ...(input.agentRunSummary === undefined ? {} : { agentRunSummary: input.agentRunSummary }),
        ...(providerTrace === undefined ? {} : { providerTraceId: providerTrace.id })
      };
      const step = await upsertSectionExtractionResultStep(client, run, input.section, stepStatus, outputSummary, input.errorSummary);
      const workflowToolCalls: WorkflowToolCall[] = [];
      for (const toolCall of input.toolCalls ?? []) {
        workflowToolCalls.push(await appendSectionWorkflowToolCall(client, run, input.section, toolCall));
      }
      await client.query("COMMIT");

      return { step, workflowToolCalls, ...(providerTrace === undefined ? {} : { providerTrace }) };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Per-section authoritative verification (B3+): verifies the section's parsed candidates through the
  // shared pure-function body and persists candidate read-model rows, but does NOT write the aggregate
  // `verify_candidate_signals` step (that is written once after every section is terminal by
  // `markVerifyCandidateSignalsSucceeded`). Deterministic pointer repair and rejected-pointer metadata
  // are handled inside the shared persistence core.
  async verifyProfileSectionCandidates(input: VerifyProfileSectionCandidatesInput): Promise<VerifyProfileSectionCandidatesResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      if (run.status !== "running") {
        throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_READY", `Profile build run '${input.profileBuildRunId}' is not running.`);
      }
      const messages = await listExtractionMessages(client, run);
      const speakerBindings = await listExtractionSpeakerBindings(client, run);
      const targetRoles = await listExtractionTargetRoles(client, run);
      const context = buildVerificationContext({
        messages,
        sourceDocumentIds: run.sourceDocumentIds,
        speakerBindings,
        targetRoles
      });
      const counts = await persistVerifiedSignals(client, {
        run,
        context,
        signals: input.signalSet.signals,
        seenCandidateKeys: new Set<string>(),
        ...(input.signalSet.warnings === undefined ? {} : { setWarnings: input.signalSet.warnings }),
        ...(input.providerTraceId === undefined ? {} : { providerTraceId: input.providerTraceId })
      });
      const candidateDetail = await listProfileBuildCandidateDetail(client, run.workspaceId, run.id);
      await client.query("COMMIT");

      return { section: input.section, candidateDetail, ...counts };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Writes the aggregate `verify_candidate_signals` step and workflow tool call once every section is
  // terminal (B3+). The aggregate counts come from durable DB rows (`observation_records`), never from
  // an in-memory signal set, so replaying this is safe and its verdict depends only on persisted state.
  async markVerifyCandidateSignalsSucceeded(
    input: MarkVerifyCandidateSignalsSucceededInput
  ): Promise<MarkVerifyCandidateSignalsSucceededResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      const candidateDetail = await listProfileBuildCandidateDetail(client, run.workspaceId, run.id);
      const outputSummary = {
        ...input.summary,
        totalCount: candidateDetail.summaries.reduce((total, summary) => total + summary.totalCount, 0),
        acceptedCount: candidateDetail.summaries.reduce((total, summary) => total + summary.acceptedCount, 0),
        rejectedCount: candidateDetail.summaries.reduce((total, summary) => total + summary.rejectedCount, 0)
      };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "verify_candidate_signals"),
        run,
        stepName: "verify_candidate_signals",
        status: "succeeded",
        inputRef: { profileBuildRunId: run.id },
        outputSummary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "verify_candidate_signals",
        toolKind: "trace",
        status: "succeeded",
        outputSummary
      });
      await client.query("COMMIT");

      return { step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Reads the durable per-section extraction status map for a run (B4+). Read-only: for each of the five
  // `extract_profile_patch:{section}` steps that exists and whose output_summary.sectionStatus parses as a
  // valid ProfileBuildSectionStatus, records {section: status}; absent/unstarted sections are omitted, so a
  // role_profile fail-fast that short-circuits the other four still yields a valid partial map. The map is
  // validated against profileBuildSectionStatusMapSchema before returning.
  async getProfileBuildSectionStatusMap(input: MarkProfileBuildStartedInput): Promise<ProfileBuildSectionStatusMap> {
    const client = await this.pool.connect();
    try {
      const run = await getProfileBuildRun(client, input);
      return await deriveProfileBuildSectionStatusMap(client, run);
    } finally {
      client.release();
    }
  }

  // Reads the durable per-section extraction status view for one run without mutating state (B6b). Profile
  // Preview binds this to the run that produced the previewed commit to render five-domain tri-state badges.
  // sectionStatuses comes from the finalized result_summary.sectionStatuses snapshot (validated against
  // profileBuildSectionStatusMapSchema); noEvidenceReasons comes from each empty_no_evidence section step's
  // output_summary.noEvidenceReason (already worker-redacted before persistence). A missing run or absent
  // outcomes returns an empty view so the read-only preview path never throws for an unpurgeable run gap.
  async getProfileBuildSectionStatusView(input: GetProfileBuildSectionStatusViewInput): Promise<ProfileBuildSectionStatusView> {
    const client = await this.pool.connect();
    try {
      const runResult = await client.query<{ resultSummary: unknown }>(
        `SELECT result_summary AS "resultSummary" FROM profile_build_runs WHERE workspace_id = $1 AND id = $2`,
        [input.workspaceId, input.profileBuildRunId]
      );
      const runRow = runResult.rows[0];
      if (runRow === undefined) {
        return {};
      }
      const view: ProfileBuildSectionStatusView = {};
      const parsedStatuses = profileBuildSectionStatusMapSchema.safeParse(parseRecord(runRow.resultSummary).sectionStatuses);
      if (parsedStatuses.success && Object.keys(parsedStatuses.data).length > 0) {
        view.sectionStatuses = parsedStatuses.data;
      }
      const noEvidenceReasons: Partial<Record<ProfileSection, string>> = {};
      for (const section of profileSectionOrder) {
        const step = await getProfileBuildStep(client, {
          workspaceId: input.workspaceId,
          profileBuildRunId: input.profileBuildRunId,
          stepName: profileBuildSectionStepName(section)
        });
        const reason = step?.outputSummary.noEvidenceReason;
        if (typeof reason === "string" && reason.length > 0) {
          noEvidenceReasons[section] = reason;
        }
      }
      if (Object.keys(noEvidenceReasons).length > 0) {
        view.noEvidenceReasons = noEvidenceReasons;
      }

      return view;
    } finally {
      client.release();
    }
  }

  // Writes the aggregate `extract_profile_patch` rollup step and workflow tool call to their terminal state
  // once every section is terminal (B4+). The section status map is recomputed from durable section-step
  // rows (never an in-memory set), so a replay converges on the same terminal state. Aggregate status:
  // `failed` when role_profile is failed_* or absent (its failure fails the whole run); otherwise
  // `succeeded` — a non-core failed_* section keeps the rollup succeeded because that gap is visible
  // per-section and drives completed_partial at run level, not a rollup failure. Single transaction.
  async markSectionExtractionRollupCompleted(
    input: MarkSectionExtractionRollupCompletedInput
  ): Promise<MarkSectionExtractionRollupCompletedResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      const sectionStatuses = await deriveProfileBuildSectionStatusMap(client, run);
      const status = resolveSectionRollupStepStatus(sectionStatuses);
      const outputSummary = { sectionStatuses, ...(input.summary ?? {}) };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "extract_profile_patch"),
        run,
        stepName: "extract_profile_patch",
        status,
        inputRef: { profileBuildRunId: run.id },
        outputSummary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "extract_profile_patch",
        toolKind: "extract",
        status,
        outputSummary
      });
      await client.query("COMMIT");

      return { step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Marks retention cleanup skipped when a run carries a failed_* section (Architecture 06 §7): discarding
  // the raw source is forbidden while a section may still need re-extraction. Replay-safe and never
  // downgrades — if retention_cleanup already reached a success terminal (`succeeded` from a real cleanup
  // or `skipped` from a prior call) the existing step and tool call are returned unchanged; otherwise the
  // step is written `skipped` with { skipped: true, reason } (+ finished_at) and the retention tool call is
  // marked `skipped` (toolKind `trace`, matching the skeleton). Single transaction.
  async markRetentionCleanupSkipped(
    input: MarkRetentionCleanupSkippedInput
  ): Promise<MarkRetentionCleanupSkippedResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      const existingStep = await getProfileBuildStep(client, {
        workspaceId: run.workspaceId,
        profileBuildRunId: run.id,
        stepName: "retention_cleanup"
      });
      if (existingStep !== undefined && (existingStep.status === "succeeded" || existingStep.status === "skipped")) {
        const existingToolCall = await getWorkflowToolCallByKey(client, run.workspaceId, `profile-build:${run.id}:retention_cleanup`);
        await client.query("COMMIT");

        return { step: existingStep, workflowToolCall: existingToolCall };
      }

      const outputSummary = { skipped: true, reason: input.reason };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "retention_cleanup"),
        run,
        stepName: "retention_cleanup",
        status: "skipped",
        inputRef: { profileBuildRunId: run.id },
        outputSummary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "retention_cleanup",
        toolKind: "trace",
        status: "skipped",
        outputSummary
      });
      await client.query("COMMIT");

      return { step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Reads one persisted profile build step for idempotent worker orchestration.
  async getProfileBuildStep(input: GetProfileBuildStepInput): Promise<ProfileBuildStep | undefined> {
    const client = await this.pool.connect();
    try {
      return await getProfileBuildStep(client, input);
    } finally {
      client.release();
    }
  }

  // Marks one queued profile build step running with an honest startedAt; a safe no-op once the
  // step has left 'queued', so BullMQ redelivery never resets an already-running or terminal step.
  async markProfileBuildStepRunning(input: GetProfileBuildStepInput): Promise<ProfileBuildStep | undefined> {
    const client = await this.pool.connect();
    try {
      return await markStepRunningIfQueued(client, input);
    } finally {
      client.release();
    }
  }

  // Reads one profile build run for worker orchestration without mutating state.
  async getProfileBuildRun(input: MarkProfileBuildStartedInput): Promise<ProfileBuildRun> {
    const client = await this.pool.connect();
    try {
      return await getProfileBuildRun(client, input);
    } finally {
      client.release();
    }
  }

  // Reads verified observations and the previous active document for deterministic merge.
  async getProfileMergeInput(input: GetProfileMergeInputInput): Promise<ProfileMergeTargetInput> {
    const client = await this.pool.connect();
    try {
      const run = await getProfileBuildRun(client, input);
      if (!run.targetRoleIds.includes(input.targetRoleId)) {
        throw new ProfileBuildRepositoryError("ROLE_CLASS_MISMATCH", `Role '${input.targetRoleId}' is not selected as a build target.`);
      }
      await assertRoleClass(client, input.workspaceId, [input.targetRoleId], "target");
      const candidateDetail = await listProfileBuildCandidateDetail(client, input.workspaceId, input.profileBuildRunId);
      const targetObservations = candidateDetail.candidatesByTargetRole
        .find((group) => group.targetRoleId === input.targetRoleId)
        ?.sections.flatMap((section) => section.observations) ?? [];
      const acceptedObservations = targetObservations.filter((observation) => observation.verification.validationStatus === "accepted");
      const rejectedObservationCount = targetObservations.filter((observation) => observation.verification.validationStatus === "rejected").length;
      const counterpartCandidates = buildMergeCounterpartCandidates(await listExtractionSpeakerBindings(client, run));
      const head = await getPersonaHead(client, input.workspaceId, input.targetRoleId);
      const previousDocument =
        head?.activeCommitId === undefined
          ? undefined
          : await getPersonaDocumentByCommit(client, input.workspaceId, input.targetRoleId, head.activeCommitId);

      return {
        run,
        targetRoleId: input.targetRoleId,
        acceptedObservations,
        counterpartCandidates,
        rejectedObservationCount,
        totalObservationCount: targetObservations.length,
        ...(previousDocument === undefined ? {} : { previousDocument })
      };
    } finally {
      client.release();
    }
  }

  // Marks merge as pending for a later phase without writing PersonaDocument state.
  async markProfileBuildMergePending(input: MarkProfileBuildMergePendingInput): Promise<MarkProfileBuildMergePendingResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      if (run.status !== "running") {
        throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_READY", `Profile build run '${input.profileBuildRunId}' is not running.`);
      }
      const outputSummary = {
        blockedReason: input.reason,
        nextPhase: "phase_4_merge_policy"
      };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "merge_profile_patch"),
        run,
        stepName: "merge_profile_patch",
        status: "queued",
        inputRef: { profileBuildRunId: run.id },
        outputSummary,
        markFinished: false
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "merge_profile_patch",
        toolKind: "merge",
        status: "queued",
        outputSummary
      });
      await client.query("COMMIT");

      return { step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Marks deterministic merge as succeeded without moving the Persona head.
  async markProfileBuildMergeSucceeded(input: MarkProfileBuildMergeSucceededInput): Promise<MarkProfileBuildMergeSucceededResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      await assertRoleClass(client, input.workspaceId, [input.targetRoleId], "target");
      const outputSummary = {
        targetRoleId: input.targetRoleId,
        verifiedObservationCount: input.verifiedObservationCount,
        changedSections: input.changedSections,
        warningCount: input.warnings.length,
        mergeSummary: input.mergeSummary,
        ...(input.documentCandidateHash === undefined ? {} : { documentCandidateHash: input.documentCandidateHash })
      };
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "merge_profile_patch"),
        run,
        stepName: "merge_profile_patch",
        status: "succeeded",
        inputRef: { profileBuildRunId: run.id, targetRoleId: input.targetRoleId },
        outputSummary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, run, {
        toolName: "merge_profile_patch",
        toolKind: "merge",
        status: "succeeded",
        outputSummary
      });
      await client.query("COMMIT");

      return { step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Records one LLM merge-decision provider trace row scoped to a run target; step state stays with markProfileBuildMergeSucceeded.
  async recordProfileMergeProviderTrace(input: RecordProfileMergeProviderTraceInput): Promise<RecordProfileMergeProviderTraceResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await getProfileBuildRun(client, input);
      const providerTrace = await insertProviderTrace(client, {
        ...input,
        redactedRequest: { ...input.redactedRequest, targetRoleId: input.targetRoleId, stepName: "merge_profile_patch" }
      });
      await client.query("COMMIT");

      return { providerTrace };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Completes a build run without creating a PersonaVersionCommit when merge has no valid delta.
  async completeProfileBuildNoDelta(input: CompleteProfileBuildNoDeltaInput): Promise<CompleteProfileBuildNoDeltaResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      assertRunNotTerminal(run);
      const updatedRun = await updateProfileBuildRunFinalStatus(client, run, "completed_no_delta", input.resultSummary);
      await upsertVersionSaveTrace(client, updatedRun, "skipped", {
        ...input.resultSummary,
        targetRoleId: input.targetRoleId,
        reason: input.reason
      });
      await client.query("COMMIT");

      return { run: updatedRun };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Finalizes the Profile Build trace summary after merge/version/retention state is durable. When
  // per-section outcomes are supplied (B3+), they are written into resultSummary and applied to the
  // Architecture 05 §3 terminal-state decision table: a failed_* non-core section while role_profile
  // succeeded upgrades the run to completed_partial regardless of delta; role_profile failed forces
  // failed (a defensive branch — the handler normally fails such runs through markProfileBuildRunFailed);
  // otherwise the status set by save (completed / completed_no_delta by delta) is left unchanged.
  async finalizeProfileBuildTrace(input: FinalizeProfileBuildTraceInput): Promise<FinalizeProfileBuildTraceResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      assertRunNotTerminal(run);
      const summary =
        input.sectionStatuses === undefined ? input.summary : { ...input.summary, sectionStatuses: input.sectionStatuses };
      const statusUpgrade = resolveFinalizeRunStatusUpgrade(input.sectionStatuses);
      const updatedRun =
        statusUpgrade === undefined
          ? await updateProfileBuildRunResultSummary(client, run, summary)
          : await updateProfileBuildRunFinalStatus(client, run, statusUpgrade, summary);
      const step = await upsertProfileBuildStep(client, {
        id: deterministicStepId(updatedRun.id, "write_trace"),
        run: updatedRun,
        stepName: "write_trace",
        status: "succeeded",
        inputRef: { profileBuildRunId: updatedRun.id },
        outputSummary: summary,
        markFinished: true
      });
      const workflowToolCall = await upsertWorkflowToolCall(client, updatedRun, {
        toolName: "write_trace",
        toolKind: "trace",
        status: "succeeded",
        outputSummary: summary
      });
      await client.query("COMMIT");

      return { run: updatedRun, step, workflowToolCall };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Saves a merged PersonaDocument version and moves the active head transactionally. The run terminal
  // status is written inline by default; the orchestrator passes finalizeRunStatus=false so the terminal
  // write is deferred to a single post-loop aggregate (092 R6), leaving a multi-target run running until
  // every target is saved.
  async savePersonaVersion(input: SavePersonaVersionInput): Promise<SavePersonaVersionResult> {
    const finalizeRunStatus = input.finalizeRunStatus ?? true;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, { workspaceId: input.workspaceId, profileBuildRunId: input.profileBuildRunId });
      assertRunNotTerminal(run);
      await assertRoleClass(client, input.workspaceId, [input.targetRoleId], "target");
      assertPersonaDocumentScope(input);
      const documentHash = buildPersonaDocumentHash(input.personaDocument);
      const existing = await findExistingVersionByHash(client, input.workspaceId, input.targetRoleId, documentHash);
      if (existing !== undefined) {
        const finalizedRun = finalizeRunStatus
          ? await updateProfileBuildRunFinalStatus(client, run, "completed_no_delta", {
              targetRoleId: input.targetRoleId,
              documentHash,
              reason: "duplicate_document_hash"
            })
          : run;
        await upsertVersionSaveTrace(client, finalizedRun, "skipped", {
          ...input.profileChangeSummary,
          targetRoleId: input.targetRoleId,
          documentHash,
          reason: "duplicate_document_hash"
        });
        await client.query("COMMIT");

        return savePersonaVersionResultSchema.parse({
          status: "completed_no_delta",
          run: finalizedRun,
          commit: existing.commit,
          document: existing.document,
          ...(existing.head === undefined ? {} : { head: existing.head }),
          documentHash
        });
      }

      const parentHead = await getPersonaHead(client, input.workspaceId, input.targetRoleId);
      const commit = await insertPersonaVersionCommit(client, input, documentHash, parentHead?.activeCommitId);
      const document = await insertPersonaDocument(client, input, documentHash);
      await insertPersonaProfileBlocks(client, input.personaDocument, documentHash, extractRecentTonePatternIds(input.profileChangeSummary));
      const head = await upsertPersonaHead(client, input.workspaceId, input.targetRoleId, input.personaDocument.personaCommitId);
      const auditId = await insertHeadMovementAudit(client, input, parentHead?.activeCommitId);
      const updatedRun = finalizeRunStatus
        ? await updateProfileBuildRunFinalStatus(client, run, "completed", {
            targetRoleId: input.targetRoleId,
            commitId: commit.id,
            documentHash
          })
        : run;
      await upsertVersionSaveTrace(client, updatedRun, "succeeded", {
        ...input.profileChangeSummary,
        targetRoleId: input.targetRoleId,
        commitId: commit.id,
        documentHash
      });
      await client.query("COMMIT");

      return savePersonaVersionResultSchema.parse({
        status: "completed",
        run: updatedRun,
        commit,
        document,
        head,
        headMovementAuditId: auditId,
        documentHash
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Finalizes a run as completed once the orchestrator has confirmed at least one target committed a real
  // version (092 R6 aggregate terminal write). The per-target save traces are already durable, so this only
  // advances the run status. assertRunNotTerminal rejects a reclaimed-failed run; the SQL guard on
  // updateProfileBuildRunFinalStatus admits completed→completed so a crash-redelivery re-finalize is a no-op.
  async finalizeProfileBuildRunCompleted(input: FinalizeProfileBuildRunCompletedInput): Promise<FinalizeProfileBuildRunCompletedResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, { workspaceId: input.workspaceId, profileBuildRunId: input.profileBuildRunId });
      assertRunNotTerminal(run);
      const updatedRun = await updateProfileBuildRunFinalStatus(client, run, "completed", input.resultSummary);
      await client.query("COMMIT");

      return { run: updatedRun };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Restores the active head to an existing commit without creating a new version.
  async restorePersonaHead(input: RestorePersonaHeadRequest): Promise<RestorePersonaHeadResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await getPersonaCommitById(client, input.workspaceId, input.targetRoleId, input.toCommitId);
      const previousHead = await getPersonaHead(client, input.workspaceId, input.targetRoleId);
      const head = await upsertPersonaHead(client, input.workspaceId, input.targetRoleId, input.toCommitId);
      const headMovementAudit = await insertRestoreHeadMovementAudit(client, input, previousHead?.activeCommitId);
      await client.query("COMMIT");

      return restorePersonaHeadResultSchema.parse({ head, headMovementAudit });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Applies source retention after a successful profile merge without deleting PersonaDocument history.
  async cleanupSourceRetentionAfterMerge(input: MarkProfileBuildStartedInput): Promise<RetentionCleanupResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, input);
      assertRunCompletedForRetention(run);
      // Architecture 06 §7 double-insurance: even for a completed/completed_no_delta run, a durable
      // failed_* section forbids discarding raw source (the worker skip is the first line of defense).
      assertNoFailedSectionForRetention(run, await deriveProfileBuildSectionStatusMap(client, run));
      const discardedSourceDocumentIds = await markDiscardableSources(client, run);
      const redactedCanonicalMessageCount = await redactCanonicalMessages(client, run.workspaceId, discardedSourceDocumentIds);
      await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, "retention_cleanup"),
        run,
        stepName: "retention_cleanup",
        status: "succeeded",
        inputRef: { sourceDocumentIds: run.sourceDocumentIds },
        outputSummary: { discardedSourceDocumentIds, redactedCanonicalMessageCount },
        markFinished: true
      });
      await upsertWorkflowToolCall(client, run, {
        toolName: "retention_cleanup",
        toolKind: "trace",
        status: "succeeded",
        outputSummary: { discardedSourceDocumentIds, redactedCanonicalMessageCount }
      });
      await client.query("COMMIT");

      return retentionCleanupResultSchema.parse({
        workspaceId: run.workspaceId,
        profileBuildRunId: run.id,
        discardedSourceDocumentIds,
        redactedCanonicalMessageCount
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Marks an unfinished run and its pending steps failed after worker retries are exhausted; no-op once terminal.
  async markProfileBuildRunFailed(input: MarkProfileBuildRunFailedInput): Promise<ProfileBuildRun | undefined> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<ProfileBuildRunRow>(
        `UPDATE profile_build_runs
            SET status = 'failed',
                result_summary = coalesce(result_summary, '{}'::jsonb) || $1::jsonb,
                updated_at = now()
          WHERE workspace_id = $2 AND id = $3 AND status IN ('queued', 'running')
          RETURNING
            id,
            workspace_id AS "workspaceId",
            source_document_ids AS "sourceDocumentIds",
            target_role_ids AS "targetRoleIds",
            context_role_ids AS "contextRoleIds",
            other_role_ids AS "otherRoleIds",
            status,
            policy_version AS "policyVersion",
            prompt_version AS "promptVersion",
            model_ref AS "modelRef",
            result_summary AS "resultSummary",
            warnings,
            created_at AS "createdAt",
            updated_at AS "updatedAt"`,
        [JSON.stringify({ failureCode: input.failureCode }), input.workspaceId, input.profileBuildRunId]
      );
      const row = result.rows[0];
      if (row === undefined) {
        await client.query("ROLLBACK");
        return undefined;
      }

      await client.query(
        `UPDATE profile_build_steps
            SET status = 'failed',
                error_summary = coalesce(error_summary, '{}'::jsonb) || $2::jsonb,
                finished_at = now()
          WHERE profile_build_run_id = $1 AND status IN ('queued', 'running')`,
        [input.profileBuildRunId, JSON.stringify({ failureCode: input.failureCode })]
      );
      await client.query("COMMIT");

      return mapProfileBuildRunRow(row);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

// Validates source, binding, and role-class readiness before queue intent is written.
async function validateProfileBuildReadiness(client: PoolClient, input: StartProfileBuildInput): Promise<void> {
  await assertWorkspaceExists(client, input.workspaceId);
  await assertNoInFlightProfileBuildRun(client, input.workspaceId);
  await assertSourceDocumentsReady(client, input.workspaceId, input.sourceDocumentIds);
  await assertSpeakerBindingsComplete(client, input.workspaceId, input.sourceDocumentIds);
  await assertRoleClass(client, input.workspaceId, input.targetRoleIds, "target");
  await assertRoleClass(client, input.workspaceId, input.contextRoleIds ?? [], "context");
  await assertRoleClass(client, input.workspaceId, input.otherRoleIds ?? [], "other");
}

// Inserts the top-level build run in queued state.
async function insertQueuedProfileBuildRun(client: PoolClient, input: StartProfileBuildInput): Promise<ProfileBuildRun> {
  const runId = input.profileBuildRunId ?? prefixedId("profile_build_run");
  const result = await client.query<ProfileBuildRunRow>(
    `INSERT INTO profile_build_runs
       (id, workspace_id, source_document_ids, target_role_ids, context_role_ids, other_role_ids, status, policy_version, prompt_version, model_ref)
     VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, 'queued', $7, $8, $9)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       source_document_ids AS "sourceDocumentIds",
       target_role_ids AS "targetRoleIds",
       context_role_ids AS "contextRoleIds",
       other_role_ids AS "otherRoleIds",
       status,
       policy_version AS "policyVersion",
       prompt_version AS "promptVersion",
       model_ref AS "modelRef",
       result_summary AS "resultSummary",
       warnings,
       created_at AS "createdAt",
       updated_at AS "updatedAt"`,
    [
      runId,
      input.workspaceId,
      JSON.stringify(input.sourceDocumentIds),
      JSON.stringify(input.targetRoleIds),
      JSON.stringify(input.contextRoleIds ?? []),
      JSON.stringify(input.otherRoleIds ?? []),
      input.policyVersion,
      input.promptVersion,
      input.modelRef ?? null
    ]
  );

  return mapProfileBuildRunRow(requiredFirstRow(result.rows, "profile build run insert"));
}

// Inserts initial trace steps for the full skeleton sequence.
async function insertInitialProfileBuildSteps(client: PoolClient, run: ProfileBuildRun): Promise<ProfileBuildStep[]> {
  const steps: Array<{ stepName: string; status: ProfileBuildStep["status"]; outputSummary: Record<string, unknown> }> = [
    { stepName: "prepare_build", status: "succeeded", outputSummary: { prepared: true } },
    { stepName: "extract_profile_patch", status: "queued", outputSummary: {} },
    { stepName: "verify_candidate_signals", status: "queued", outputSummary: {} },
    { stepName: "merge_profile_patch", status: "queued", outputSummary: {} },
    { stepName: "save_persona_version", status: "queued", outputSummary: {} },
    { stepName: "retention_cleanup", status: "queued", outputSummary: {} },
    { stepName: "write_trace", status: "queued", outputSummary: {} }
  ];
  const inserted: ProfileBuildStep[] = [];

  for (const step of steps) {
    inserted.push(
      await upsertProfileBuildStep(client, {
        id: deterministicStepId(run.id, step.stepName),
        run,
        stepName: step.stepName,
        status: step.status,
        inputRef: {
          sourceDocumentIds: run.sourceDocumentIds,
          targetRoleIds: run.targetRoleIds,
          contextRoleIds: run.contextRoleIds,
          otherRoleIds: run.otherRoleIds
        },
        outputSummary: step.outputSummary,
        markFinished: step.status === "succeeded"
      })
    );
  }

  return inserted;
}

// Inserts the durable queue intent for the profile-build worker.
async function insertProfileBuildOutbox(client: PoolClient, run: ProfileBuildRun): Promise<ProfileBuildOutboxRow> {
  const task = startProfileBuildTaskSchema.parse({
    queueName: "profile-build",
    jobName: "start_profile_build",
    payload: {
      workspaceId: run.workspaceId,
      profileBuildRunId: run.id
    }
  });
  const result = await client.query<ProfileBuildOutboxRow>(
    `INSERT INTO queue_outbox (id, workspace_id, queue_name, job_name, job_id, payload, status)
     VALUES ($1, $2, 'profile-build', 'start_profile_build', $3, $4::jsonb, 'pending')
     RETURNING id, queue_name AS "queueName", job_name AS "jobName", job_id AS "jobId"`,
    [prefixedId("outbox"), run.workspaceId, deterministicProfileBuildJobId(run.id), JSON.stringify(task.payload)]
  );

  return requiredFirstRow(result.rows, "profile build outbox insert");
}

interface MarkRunRunningOutcome {
  run: ProfileBuildRun;
  // True when the run was already terminal (failed/cancelled/completed*): the guarded UPDATE matched
  // 0 rows and the run was re-read for the terminal-skip return path.
  alreadyTerminal: boolean;
}

// Marks the run running while preserving idempotency for duplicate delivery, stamping the worker running
// lease (task 086 D3). The UPDATE is guarded to `status IN ('queued','running')`; a terminal run matches
// 0 rows and is re-read so markProfileBuildStarted can skip it rather than writing state onto it.
async function markRunRunning(client: PoolClient, input: MarkProfileBuildStartedInput): Promise<MarkRunRunningOutcome> {
  const leaseTtlMs = input.leaseTtlMs ?? 180_000;
  const leaseOwner = input.leaseOwner ?? null;
  const result = await client.query<ProfileBuildRunRow>(
    `UPDATE profile_build_runs
        SET status = CASE WHEN status = 'queued' THEN 'running' ELSE status END,
            lease_expires_at = now() + ($3::double precision * interval '1 millisecond'),
            lease_owner = $4,
            updated_at = now()
      WHERE workspace_id = $1 AND id = $2 AND status IN ('queued', 'running')
      RETURNING
        id,
        workspace_id AS "workspaceId",
        source_document_ids AS "sourceDocumentIds",
        target_role_ids AS "targetRoleIds",
        context_role_ids AS "contextRoleIds",
        other_role_ids AS "otherRoleIds",
        status,
        policy_version AS "policyVersion",
        prompt_version AS "promptVersion",
        model_ref AS "modelRef",
        result_summary AS "resultSummary",
        warnings,
        created_at AS "createdAt",
        updated_at AS "updatedAt"`,
    [input.workspaceId, input.profileBuildRunId, leaseTtlMs, leaseOwner]
  );
  const row = result.rows[0];
  if (row !== undefined) {
    return { run: mapProfileBuildRunRow(row), alreadyTerminal: false };
  }

  // 0 rows: either the run does not exist (getProfileBuildRun throws NOT_FOUND) or it is already terminal.
  const existing = await getProfileBuildRun(client, input);
  return { run: existing, alreadyTerminal: true };
}

interface ExpiredRunRow {
  id: string;
  workspaceId: string;
}

// Q1: atomically claims the undelivered (pending/failed_retryable) outbox rows of timed-out queued runs
// and terminates them (failed_final), returning their run ids. Claiming first means a publisher already
// advancing a row (publishing/sent) keeps that row — worker present, run handed back to the normal chain.
async function claimUndeliveredProfileBuildOutbox(client: PoolClient, queuedTimeoutMs: number): Promise<string[]> {
  const result = await client.query<{ runId: string | null }>(
    `UPDATE queue_outbox
        SET status = 'failed_final',
            last_error_redacted = 'terminated by profile build queued watchdog',
            next_attempt_at = NULL,
            updated_at = now()
      WHERE queue_name = 'profile-build'
        AND status IN ('pending', 'failed_retryable')
        AND payload->>'profileBuildRunId' IN (
          SELECT id
            FROM profile_build_runs
           WHERE status = 'queued'
             AND created_at < now() - ($1::double precision * interval '1 millisecond')
        )
      RETURNING payload->>'profileBuildRunId' AS "runId"`,
    [queuedTimeoutMs]
  );

  return result.rows.map((row) => row.runId).filter((runId): runId is string => runId !== null);
}

// Q1 second step: fails only the queued runs whose outbox was claimed above (WORKER_UNAVAILABLE).
async function failQueuedRunsByIds(client: PoolClient, runIds: string[]): Promise<ExpiredRunRow[]> {
  if (runIds.length === 0) {
    return [];
  }
  const result = await client.query<ExpiredRunRow>(
    `UPDATE profile_build_runs
        SET status = 'failed',
            result_summary = coalesce(result_summary, '{}'::jsonb) || $1::jsonb,
            updated_at = now()
      WHERE id = ANY($2::text[]) AND status = 'queued'
      RETURNING id, workspace_id AS "workspaceId"`,
    [JSON.stringify({ failureCode: profileBuildWorkerUnavailableErrorCode }), runIds]
  );

  return result.rows;
}

// Q2: fails timed-out queued runs uncovered by any fresh heartbeat for the profile-build queue
// (outbox already delivered / job lost with the worker). WORKER_UNAVAILABLE.
async function failQueuedRunsWithoutFreshHeartbeat(
  client: PoolClient,
  queuedTimeoutMs: number,
  heartbeatFreshnessMs: number
): Promise<ExpiredRunRow[]> {
  const result = await client.query<ExpiredRunRow>(
    `UPDATE profile_build_runs
        SET status = 'failed',
            result_summary = coalesce(result_summary, '{}'::jsonb) || $1::jsonb,
            updated_at = now()
      WHERE status = 'queued'
        AND created_at < now() - ($2::double precision * interval '1 millisecond')
        AND NOT EXISTS (
          SELECT 1
            FROM worker_heartbeats
           WHERE last_seen_at >= now() - ($3::double precision * interval '1 millisecond')
             AND queues ? 'profile-build'
        )
      RETURNING id, workspace_id AS "workspaceId"`,
    [JSON.stringify({ failureCode: profileBuildWorkerUnavailableErrorCode }), queuedTimeoutMs, heartbeatFreshnessMs]
  );

  return result.rows;
}

// Terminates any still-undelivered outbox rows of the given runs (failed_final); delivered `sent` rows
// are left untouched (they are not replayed by the publisher).
async function terminatePendingProfileBuildOutbox(client: PoolClient, runIds: string[]): Promise<void> {
  if (runIds.length === 0) {
    return;
  }
  await client.query(
    `UPDATE queue_outbox
        SET status = 'failed_final',
            last_error_redacted = 'terminated by profile build queued watchdog',
            next_attempt_at = NULL,
            updated_at = now()
      WHERE queue_name = 'profile-build'
        AND status IN ('pending', 'failed_retryable')
        AND payload->>'profileBuildRunId' = ANY($1::text[])`,
    [runIds]
  );
}

// Lease sweep: fails running runs whose lease expired, or a legacy NULL-lease run past the fallback
// timeout (pre-migration / abnormal paths). RUN_LEASE_EXPIRED.
async function failRunningRunsWithExpiredLease(client: PoolClient, legacyRunningTimeoutMs: number): Promise<ExpiredRunRow[]> {
  const result = await client.query<ExpiredRunRow>(
    `UPDATE profile_build_runs
        SET status = 'failed',
            result_summary = coalesce(result_summary, '{}'::jsonb) || $1::jsonb,
            updated_at = now()
      WHERE status = 'running'
        AND (
          (lease_expires_at IS NOT NULL AND lease_expires_at < now())
          OR (lease_expires_at IS NULL AND updated_at < now() - ($2::double precision * interval '1 millisecond'))
        )
      RETURNING id, workspace_id AS "workspaceId"`,
    [JSON.stringify({ failureCode: profileBuildRunLeaseExpiredErrorCode }), legacyRunningTimeoutMs]
  );

  return result.rows;
}

// Places every queued/running step of the given runs into the markProfileBuildRunFailed step shape
// (failed + errorSummary.failureCode + finished_at), so the trace surface stays consistent.
async function failProfileBuildStepsForRuns(client: PoolClient, runIds: string[], failureCode: string): Promise<void> {
  if (runIds.length === 0) {
    return;
  }
  await client.query(
    `UPDATE profile_build_steps
        SET status = 'failed',
            error_summary = coalesce(error_summary, '{}'::jsonb) || $2::jsonb,
            finished_at = now()
      WHERE profile_build_run_id = ANY($1::text[]) AND status IN ('queued', 'running')`,
    [runIds, JSON.stringify({ failureCode })]
  );
}

// Reads a profile build run without changing its status.
async function getProfileBuildRun(queryable: Queryable, input: MarkProfileBuildStartedInput): Promise<ProfileBuildRun> {
  const result = await queryable.query<ProfileBuildRunRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       source_document_ids AS "sourceDocumentIds",
       target_role_ids AS "targetRoleIds",
       context_role_ids AS "contextRoleIds",
       other_role_ids AS "otherRoleIds",
       status,
       policy_version AS "policyVersion",
       prompt_version AS "promptVersion",
       model_ref AS "modelRef",
       result_summary AS "resultSummary",
       warnings,
       created_at AS "createdAt",
       updated_at AS "updatedAt"
     FROM profile_build_runs
     WHERE workspace_id = $1 AND id = $2`,
    [input.workspaceId, input.profileBuildRunId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_FOUND", `Profile build run '${input.profileBuildRunId}' was not found.`);
  }

  return mapProfileBuildRunRow(row);
}

// Lists canonical messages selected for extraction in deterministic source/order order.
async function listExtractionMessages(client: PoolClient, run: ProfileBuildRun): Promise<ProfileExtractionCanonicalMessage[]> {
  const result = await client.query<ProfileExtractionCanonicalMessage>(
    `SELECT
       id,
       source_document_id AS "sourceDocumentId",
       source_message_id AS "sourceMessageId",
       order_index AS "orderIndex",
       source_speaker_label AS "sourceSpeakerLabel",
       text,
       source_span AS "sourceSpan",
       origin,
       timestamp
     FROM canonical_conversation_messages
     WHERE workspace_id = $1 AND source_document_id = ANY($2::text[])
     ORDER BY source_document_id ASC, order_index ASC`,
    [run.workspaceId, run.sourceDocumentIds]
  );

  return result.rows;
}

// Lists confirmed source-speaker bindings selected for extraction context.
async function listExtractionSpeakerBindings(client: PoolClient, run: ProfileBuildRun): Promise<ProfileExtractionSpeakerBinding[]> {
  const result = await client.query<ProfileExtractionSpeakerBinding>(
    `SELECT
       ss.source_document_id AS "sourceDocumentId",
       ss.source_speaker_label AS "sourceSpeakerLabel",
       b.workspace_role_id AS "workspaceRoleId",
       wr.display_name AS "workspaceRoleDisplayName",
       wr.profile_class AS "profileClass",
       b.action
     FROM source_speakers ss
     JOIN speaker_role_bindings b
       ON b.workspace_id = ss.workspace_id
      AND b.source_document_id = ss.source_document_id
      AND b.source_speaker_id = ss.id
      AND b.status = 'confirmed'
     LEFT JOIN workspace_roles wr
       ON wr.workspace_id = b.workspace_id
      AND wr.id = b.workspace_role_id
     WHERE ss.workspace_id = $1 AND ss.source_document_id = ANY($2::text[])
     ORDER BY ss.source_document_id ASC, ss.source_speaker_label ASC`,
    [run.workspaceId, run.sourceDocumentIds]
  );

  return result.rows.map((row) => ({
    ...row,
    profileClass: row.profileClass === "target" || row.profileClass === "context" || row.profileClass === "other" ? row.profileClass : null
  }));
}

// Builds the counterpart-role alias set used by merge to resolve accepted relationship scope hints.
// Both context- and target-class bindings are collected: in a dual-target build one target role is the
// relationship counterpart of another, so its labels must be resolvable as a counterpart too.
function buildMergeCounterpartCandidates(bindings: ProfileExtractionSpeakerBinding[]): ProfileMergeCounterpartCandidate[] {
  const byRoleId = new Map<string, Set<string>>();
  for (const binding of bindings) {
    if ((binding.profileClass !== "context" && binding.profileClass !== "target") || binding.workspaceRoleId === null) {
      continue;
    }

    const labels = byRoleId.get(binding.workspaceRoleId) ?? new Set<string>();
    labels.add(binding.sourceSpeakerLabel);
    if (binding.workspaceRoleDisplayName !== null) {
      labels.add(binding.workspaceRoleDisplayName);
    }
    byRoleId.set(binding.workspaceRoleId, labels);
  }

  return [...byRoleId.entries()]
    .map(([roleId, labels]) => ({ roleId, labels: [...labels].sort() }))
    .sort((left, right) => left.roleId.localeCompare(right.roleId));
}

// Lists target roles selected for the extraction request.
async function listExtractionTargetRoles(client: PoolClient, run: ProfileBuildRun): Promise<ProfileExtractionTargetRole[]> {
  const result = await client.query<ProfileExtractionTargetRole>(
    `SELECT id, display_name AS "displayName", profile_class AS "profileClass"
     FROM workspace_roles
     WHERE workspace_id = $1 AND id = ANY($2::text[])
     ORDER BY display_name ASC, id ASC`,
    [run.workspaceId, run.targetRoleIds]
  );

  return result.rows.filter((row) => row.profileClass === "target");
}

// Builds a deterministic hash for the redacted extraction request scope.
function buildExtractionRequestHash(
  run: ProfileBuildRun,
  messages: ProfileExtractionCanonicalMessage[],
  speakerBindings: ProfileExtractionSpeakerBinding[],
  targetRoles: ProfileExtractionTargetRole[]
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        runId: run.id,
        sourceDocumentIds: run.sourceDocumentIds,
        targetRoleIds: run.targetRoleIds,
        promptVersion: run.promptVersion,
        policyVersion: run.policyVersion,
        messages: messages.map((message) => ({
          sourceDocumentId: message.sourceDocumentId,
          sourceMessageId: message.sourceMessageId,
          sourceSpeakerLabel: message.sourceSpeakerLabel,
          text: message.text
        })),
        speakerBindings,
        targetRoles
      })
    )
    .digest("hex");
}

// Inserts one provider trace row for extraction parsing or rejection.
async function insertProviderTrace(client: PoolClient, input: RecordProfileExtractionTraceInput): Promise<ProviderTrace> {
  const result = await client.query<ProviderTraceRow>(
    `INSERT INTO provider_traces
       (id, workspace_id, profile_build_run_id, provider_surface_id, prompt_template_id, json_schema_id, policy_version, model_ref, request_hash, redacted_request, redacted_response, parse_status, rejection_reason, token_usage, latency_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12, $13, $14::jsonb, $15)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       provider_surface_id AS "providerSurfaceId",
       prompt_template_id AS "promptTemplateId",
       json_schema_id AS "jsonSchemaId",
       policy_version AS "policyVersion",
       model_ref AS "modelRef",
       request_hash AS "requestHash",
       redacted_request AS "redactedRequest",
       redacted_response AS "redactedResponse",
       parse_status AS "parseStatus",
       rejection_reason AS "rejectionReason",
       token_usage AS "tokenUsage",
       latency_ms AS "latencyMs",
       created_at AS "createdAt"`,
    [
      prefixedId("provider_trace"),
      input.workspaceId,
      input.profileBuildRunId,
      input.providerSurfaceId,
      input.promptTemplateId,
      input.jsonSchemaId,
      input.policyVersion,
      input.modelRef ?? null,
      input.requestHash,
      JSON.stringify(input.redactedRequest),
      input.redactedResponse === undefined ? null : JSON.stringify(input.redactedResponse),
      input.parseStatus,
      input.rejectionReason ?? null,
      input.tokenUsage === undefined ? null : JSON.stringify(input.tokenUsage),
      input.latencyMs ?? null
    ]
  );

  return mapProviderTraceRow(requiredFirstRow(result.rows, "provider trace insert"));
}

interface CandidateVerificationInput {
  messages: ProfileExtractionCanonicalMessage[];
  providerTraceId?: string;
  run: ProfileBuildRun;
  signalSet: ProfileExtractionSignalSet;
  speakerBindings: ProfileExtractionSpeakerBinding[];
  targetRoles: ProfileExtractionTargetRole[];
}

// Verifies all parsed profile signals and persists candidate read-model rows (aggregate legacy path).
async function verifyCandidateSignals(
  client: PoolClient,
  input: CandidateVerificationInput
): Promise<{ acceptedCount: number; rejectedCount: number; warningCount: number }> {
  const context = buildVerificationContext({
    messages: input.messages,
    sourceDocumentIds: input.run.sourceDocumentIds,
    speakerBindings: input.speakerBindings,
    targetRoles: input.targetRoles
  });

  return persistVerifiedSignals(client, {
    run: input.run,
    context,
    signals: input.signalSet.signals,
    seenCandidateKeys: new Set<string>(),
    ...(input.signalSet.warnings === undefined ? {} : { setWarnings: input.signalSet.warnings }),
    ...(input.providerTraceId === undefined ? {} : { providerTraceId: input.providerTraceId })
  });
}

interface PersistVerifiedSignalsInput {
  run: ProfileBuildRun;
  context: VerificationContext;
  signals: ProfilePatchSignal[];
  seenCandidateKeys: Set<string>;
  setWarnings?: string[];
  providerTraceId?: string;
}

// Shared verify-then-persist core called by both the aggregate legacy path (`verifyCandidateSignals`)
// and the per-section authoritative path (`verifyProfileSectionCandidates`). Verification is the pure,
// side-effect-free shared body (parity with the dry-run tool by construction), so this function only
// owns the persistence: deterministic pointer repair inside verification rewrites messageId to its
// qualified form, so the dedupe key, observation id, and evidence id all derive from the repaired
// `effectiveObservation`. A repaired pointer stamps `pointerRepaired` into evidence source_span, and a
// rejected candidate stores redaction-safe `rejectedPointerMeta` in the observation scope.
async function persistVerifiedSignals(
  client: PoolClient,
  input: PersistVerifiedSignalsInput
): Promise<{ acceptedCount: number; rejectedCount: number; warningCount: number }> {
  let acceptedCount = 0;
  let rejectedCount = 0;
  let warningCount = 0;

  for (const warning of input.setWarnings ?? []) {
    await insertTraceIssue(client, input.run, "PROFILE_EXTRACTION_WARNING", warning, "warning", `set:${warning}`);
    warningCount += 1;
  }

  for (const signal of input.signals) {
    for (const warning of signal.warnings ?? []) {
      await insertTraceIssue(client, input.run, "PROFILE_SIGNAL_WARNING", warning, "warning", `${signal.targetRoleHint}:${signal.section}:${warning}`);
      warningCount += 1;
    }

    for (const observation of signal.observations) {
      const decision: CandidateVerificationDecision = verifyCandidateObservation(input.context, signal.targetRoleHint, signal.section, observation);
      const candidateKey = buildCandidateDedupeKey(input.run.id, signal.targetRoleHint, signal.section, decision.effectiveObservation);
      if (input.seenCandidateKeys.has(candidateKey)) {
        continue;
      }
      input.seenCandidateKeys.add(candidateKey);

      const evidenceViews = await insertVerifiedEvidenceRefs(client, input.run, decision.evidence, decision.pointerRepaired === true);
      const observationRecord = await insertObservationRecord(client, {
        run: input.run,
        ...(decision.targetRoleId === undefined ? {} : { targetRoleId: decision.targetRoleId }),
        section: signal.section,
        observation: decision.effectiveObservation,
        targetRoleHint: signal.targetRoleHint,
        ...(input.providerTraceId === undefined ? {} : { providerTraceId: input.providerTraceId }),
        validationStatus: decision.rejectionReason === undefined ? "validated" : "rejected",
        ...(decision.rejectionReason === undefined ? {} : { rejectionReason: decision.rejectionReason }),
        ...(decision.rejectionReason === undefined || decision.rejectedPointerMeta === undefined
          ? {}
          : { rejectedPointerMeta: decision.rejectedPointerMeta }),
        evidenceRefIds: evidenceViews.map((evidence) => evidence.evidenceRefId)
      });

      if (decision.rejectionReason === undefined && decision.targetRoleId !== undefined) {
        acceptedCount += 1;
        await insertPersonEvidenceIndexRows(client, input.run, observationRecord.id, decision.targetRoleId, signal.section, evidenceViews);
      } else {
        rejectedCount += 1;
        await insertTraceIssue(
          client,
          input.run,
          "PROFILE_CANDIDATE_REJECTED",
          `Rejected profile candidate: ${decision.rejectionReason ?? "unknown"}.`,
          "warning",
          observationRecord.id
        );
      }
    }
  }

  return { acceptedCount, rejectedCount, warningCount };
}

// Inserts evidence refs only after message, quote, speaker, and role validation have succeeded.
// `pointerRepaired` marks evidence whose observation had a deterministic messageId repair (quote
// uniquely relocated the message); it is recorded in the source_span JSONB (not a new column and not a
// quote_match_status enum value) so repaired evidence stays queryable (`source_span->>'pointerRepaired'`)
// with the smallest surface change — quoteMatchStatus keeps its 'exact'/'normalized' contract.
async function insertVerifiedEvidenceRefs(
  client: PoolClient,
  run: ProfileBuildRun,
  evidence: CandidateEvidenceInsert[],
  pointerRepaired: boolean
): Promise<ProfileCandidateEvidenceView[]> {
  const views: ProfileCandidateEvidenceView[] = [];
  for (const item of evidence) {
    const id = deterministicEvidenceRefId(run.id, item);
    const sourceSpan = {
      ...item.sourceSpan,
      evidenceRole: item.evidenceRole,
      ...(pointerRepaired ? { pointerRepaired: true } : {})
    };
    const result = await client.query<EvidenceRefRow>(
      `INSERT INTO evidence_refs
         (id, workspace_id, source_document_id, canonical_message_id, source_message_id, speaker_role_id, quote, source_span, quote_match_status, dedupe_key, timestamp)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE
         SET quote = EXCLUDED.quote,
             source_span = EXCLUDED.source_span,
             quote_match_status = EXCLUDED.quote_match_status
       RETURNING
         id,
         workspace_id AS "workspaceId",
         source_document_id AS "sourceDocumentId",
         canonical_message_id AS "canonicalMessageId",
         source_message_id AS "sourceMessageId",
         speaker_role_id AS "speakerRoleId",
         quote,
         quote_match_status AS "quoteMatchStatus",
         created_at AS "createdAt"`,
      [
        id,
        run.workspaceId,
        item.sourceDocumentId,
        item.canonicalMessageId,
        item.sourceMessageId,
        item.speakerRoleId,
        item.quote,
        JSON.stringify(sourceSpan),
        item.quoteMatchStatus,
        deterministicEvidenceDedupeKey(run.id, item),
        item.timestamp
      ]
    );
    views.push(mapEvidenceRefRow(requiredFirstRow(result.rows, "evidence ref upsert"), item.evidenceRole));
  }

  return views;
}

// Inserts one durable observation record for an accepted or rejected candidate.
async function insertObservationRecord(
  client: PoolClient,
  input: {
    evidenceRefIds: string[];
    observation: CandidateObservation;
    providerTraceId?: string;
    rejectionReason?: ProfileCandidateRejectionReason;
    rejectedPointerMeta?: RejectedPointerMeta[];
    run: ProfileBuildRun;
    section: ProfileSection;
    targetRoleHint: string;
    targetRoleId?: string;
    validationStatus: "validated" | "rejected";
  }
): Promise<ObservationRecordRow> {
  const id = deterministicObservationRecordId(input.run.id, input.targetRoleId ?? input.targetRoleHint, input.section, input.observation);
  // Rejected candidates carry redaction-safe pointer metadata (messageId + quote length/hash, never the
  // raw quote) so offline analysis/replay of rejections has coordinates without leaking source text.
  // Validated rows never store it (the accepted evidence rows already hold the real pointers).
  const scope = {
    targetRoleHint: input.targetRoleHint,
    ...(input.providerTraceId === undefined ? {} : { providerTraceId: input.providerTraceId }),
    ...(input.observation.scopeHint === undefined ? {} : { scopeHint: input.observation.scopeHint }),
    // ADR-019 B1: the optional counterpart-view statement rides the free-form scope payload so the
    // merge applicator can consume it without widening the observation row contract.
    ...(input.observation.perceivedCounterpartView === undefined
      ? {}
      : { perceivedCounterpartView: input.observation.perceivedCounterpartView }),
    evidencePointerCount: input.observation.evidencePointers.length,
    ...(input.rejectionReason !== undefined && input.rejectedPointerMeta !== undefined
      ? { rejectedPointerMeta: input.rejectedPointerMeta }
      : {})
  };
  const result = await client.query<ObservationRecordRow>(
    `INSERT INTO observation_records
       (id, workspace_id, profile_build_run_id, target_role_id, section, claim, evidence_ref_ids, scope, validation_status, rejection_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10)
     ON CONFLICT (id) DO UPDATE
       SET evidence_ref_ids = EXCLUDED.evidence_ref_ids,
           scope = EXCLUDED.scope,
           validation_status = EXCLUDED.validation_status,
           rejection_reason = EXCLUDED.rejection_reason
     RETURNING
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       target_role_id AS "targetRoleId",
       section,
       claim,
       evidence_ref_ids AS "evidenceRefIds",
       scope,
       validation_status AS "validationStatus",
       rejection_reason AS "rejectionReason",
       created_at AS "createdAt"`,
    [
      id,
      input.run.workspaceId,
      input.run.id,
      input.targetRoleId ?? null,
      input.section,
      input.observation.claim,
      JSON.stringify(input.evidenceRefIds),
      JSON.stringify(scope),
      input.validationStatus,
      input.rejectionReason ?? null
    ]
  );

  return requiredFirstRow(result.rows, "observation record upsert");
}

// Inserts lookup index rows for accepted observations only.
async function insertPersonEvidenceIndexRows(
  client: PoolClient,
  run: ProfileBuildRun,
  observationRecordId: string,
  targetRoleId: string,
  section: ProfileSection,
  evidenceRefs: ProfileCandidateEvidenceView[]
): Promise<void> {
  for (const evidence of evidenceRefs) {
    const id = `person_evidence_${hashId(`${run.id}:${observationRecordId}:${evidence.evidenceRefId}:${evidence.evidenceRole}`)}`;
    await client.query(
      `INSERT INTO person_evidence_index
         (id, workspace_id, role_id, evidence_ref_id, observation_record_id, evidence_role, section, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE
         SET evidence_role = EXCLUDED.evidence_role,
             section = EXCLUDED.section`,
      [
        id,
        run.workspaceId,
        targetRoleId,
        evidence.evidenceRefId,
        observationRecordId,
        evidence.evidenceRole,
        section,
        createHash("sha256").update(`${targetRoleId}:${section}:${evidence.evidenceRefId}`).digest("hex")
      ]
    );
  }
}

// Inserts deterministic trace issues for candidate warnings or rejections.
async function insertTraceIssue(
  client: PoolClient,
  run: ProfileBuildRun,
  issueCode: string,
  message: string,
  severity: "info" | "warning" | "error",
  dedupeSeed: string
): Promise<void> {
  await client.query(
    `INSERT INTO trace_issues (id, workspace_id, trace_scope, scope_id, severity, issue_code, message)
     VALUES ($1, $2, 'profile_build', $3, $4, $5, $6)
     ON CONFLICT (id) DO NOTHING`,
    [`trace_issue_${hashId(`${run.id}:${issueCode}:${dedupeSeed}`)}`, run.workspaceId, run.id, severity, issueCode, message.slice(0, 500)]
  );
}

// Reads candidate detail rows for one profile build run.
async function listProfileBuildCandidateDetail(
  client: PoolClient,
  workspaceId: string,
  profileBuildRunId: string
): Promise<ProfileBuildCandidateDetailResponse> {
  const observationResult = await client.query<ObservationRecordRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       target_role_id AS "targetRoleId",
       section,
       claim,
       evidence_ref_ids AS "evidenceRefIds",
       scope,
       validation_status AS "validationStatus",
       rejection_reason AS "rejectionReason",
       created_at AS "createdAt"
     FROM observation_records
     WHERE workspace_id = $1 AND profile_build_run_id = $2
     ORDER BY created_at ASC, id ASC`,
    [workspaceId, profileBuildRunId]
  );
  const evidenceRefIds = uniqueStrings(observationResult.rows.flatMap((row) => parseStringArray(row.evidenceRefIds)));
  const evidenceById = evidenceRefIds.length === 0 ? new Map<string, ProfileCandidateEvidenceView>() : await listEvidenceRefsById(client, workspaceId, evidenceRefIds);
  const observations = observationResult.rows.map((row) => mapObservationRecordRow(row, evidenceById));

  return profileBuildCandidateDetailResponseSchema.parse({
    workspaceId,
    profileBuildRunId,
    summaries: buildCandidateSummaries(observations),
    candidatesByTargetRole: buildCandidateGroups(observations)
  });
}

// Reads evidence refs for candidate read-model rows.
async function listEvidenceRefsById(
  client: PoolClient,
  workspaceId: string,
  evidenceRefIds: string[]
): Promise<Map<string, ProfileCandidateEvidenceView>> {
  const result = await client.query<EvidenceRefRow & { sourceSpan: unknown }>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       canonical_message_id AS "canonicalMessageId",
       source_message_id AS "sourceMessageId",
       speaker_role_id AS "speakerRoleId",
       quote,
       source_span AS "sourceSpan",
       quote_match_status AS "quoteMatchStatus",
       created_at AS "createdAt"
     FROM evidence_refs
     WHERE workspace_id = $1 AND id = ANY($2::text[])`,
    [workspaceId, evidenceRefIds]
  );

  return new Map(
    result.rows.map((row) => {
      const sourceSpan = parseRecord(row.sourceSpan);
      const evidenceRole = sourceSpan.evidenceRole === "counter" ? "counter" : "support";
      const view = mapEvidenceRefRow(row, evidenceRole);

      return [view.evidenceRefId, view];
    })
  );
}

// Maps one evidence ref row into a candidate evidence read view.
function mapEvidenceRefRow(row: EvidenceRefRow, evidenceRole: "support" | "counter"): ProfileCandidateEvidenceView {
  return {
    evidenceRefId: row.id,
    sourceDocumentId: row.sourceDocumentId,
    ...(row.canonicalMessageId === null ? {} : { canonicalMessageId: row.canonicalMessageId }),
    sourceMessageId: row.sourceMessageId,
    ...(row.speakerRoleId === null ? {} : { speakerRoleId: row.speakerRoleId }),
    quote: row.quote,
    quoteMatchStatus: row.quoteMatchStatus === "normalized" ? "normalized" : "exact",
    evidenceRole,
    createdAt: row.createdAt.toISOString()
  };
}

// Maps one observation row plus evidence refs into a candidate observation view.
function mapObservationRecordRow(
  row: ObservationRecordRow,
  evidenceById: Map<string, ProfileCandidateEvidenceView>
): ProfileCandidateObservationView {
  if (row.profileBuildRunId === null) {
    throw new Error(`Observation '${row.id}' is missing a profile build run id.`);
  }

  const evidenceRefIds = parseStringArray(row.evidenceRefIds);
  const evidenceRefs = evidenceRefIds.flatMap((evidenceRefId) => {
    const evidence = evidenceById.get(evidenceRefId);
    return evidence === undefined ? [] : [evidence];
  });

  return {
    observationRecordId: row.id,
    workspaceId: row.workspaceId,
    profileBuildRunId: row.profileBuildRunId,
    ...(row.targetRoleId === null ? {} : { targetRoleId: row.targetRoleId }),
    section: row.section as ProfileSection,
    claim: row.claim,
    scope: parseRecord(row.scope),
    verification: {
      validationStatus: row.validationStatus === "validated" ? "accepted" : "rejected",
      ...(row.rejectionReason === null ? {} : { rejectionReason: row.rejectionReason as ProfileCandidateRejectionReason }),
      evidenceRefIds,
      evidenceRefs
    },
    createdAt: row.createdAt.toISOString()
  };
}

// Builds target/section summaries for candidate detail responses.
function buildCandidateSummaries(observations: ProfileCandidateObservationView[]): ProfileDomainCandidateSummary[] {
  const summaries = new Map<string, ProfileDomainCandidateSummary>();
  for (const observation of observations) {
    const key = `${observation.targetRoleId ?? ""}:${observation.section}`;
    const summary =
      summaries.get(key) ??
      ({
        ...(observation.targetRoleId === undefined ? {} : { targetRoleId: observation.targetRoleId }),
        section: observation.section,
        totalCount: 0,
        acceptedCount: 0,
        rejectedCount: 0,
        rejectionReasons: []
      } satisfies ProfileDomainCandidateSummary);
    summary.totalCount += 1;
    if (observation.verification.validationStatus === "accepted") {
      summary.acceptedCount += 1;
    } else {
      summary.rejectedCount += 1;
      const reason = observation.verification.rejectionReason;
      if (reason !== undefined) {
        const existing = summary.rejectionReasons.find((item) => item.reason === reason);
        if (existing === undefined) {
          summary.rejectionReasons.push({ reason, count: 1 });
        } else {
          existing.count += 1;
        }
      }
    }
    summaries.set(key, summary);
  }

  return [...summaries.values()].sort(compareCandidateSummary);
}

// Builds grouped candidate observations for trace detail responses.
function buildCandidateGroups(observations: ProfileCandidateObservationView[]): ProfileBuildCandidateDetailResponse["candidatesByTargetRole"] {
  const grouped = new Map<string, ProfileCandidateObservationView[]>();
  for (const observation of observations) {
    const key = observation.targetRoleId ?? "";
    grouped.set(key, [...(grouped.get(key) ?? []), observation]);
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([targetRoleId, targetObservations]) => {
      const sectionGroups = new Map<ProfileSection, ProfileCandidateObservationView[]>();
      for (const observation of targetObservations) {
        sectionGroups.set(observation.section, [...(sectionGroups.get(observation.section) ?? []), observation]);
      }

      return {
        ...(targetRoleId.length === 0 ? {} : { targetRoleId }),
        sections: [...sectionGroups.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([section, sectionObservations]) => ({
            section,
            summary: buildCandidateSummaries(sectionObservations)[0] ?? {
              ...(targetRoleId.length === 0 ? {} : { targetRoleId }),
              section,
              totalCount: 0,
              acceptedCount: 0,
              rejectedCount: 0,
              rejectionReasons: []
            },
            observations: sectionObservations
          }))
      };
    });
}

// Sorts candidate summaries deterministically.
function compareCandidateSummary(left: ProfileDomainCandidateSummary, right: ProfileDomainCandidateSummary): number {
  const targetCompare = (left.targetRoleId ?? "").localeCompare(right.targetRoleId ?? "");
  return targetCompare === 0 ? left.section.localeCompare(right.section) : targetCompare;
}

// Builds one deterministic key for duplicate candidate suppression.
function buildCandidateDedupeKey(
  profileBuildRunId: string,
  targetRoleHint: string,
  section: ProfileSection,
  observation: CandidateObservation
): string {
  return createHash("sha256")
    .update(
      stableStringify({
        profileBuildRunId,
        targetRoleHint: normalizeForMatch(targetRoleHint),
        section,
        claim: normalizeForMatch(observation.claim),
        evidencePointers: observation.evidencePointers.map((pointer) => ({
          messageId: normalizeForMatch(pointer.messageId),
          quote: normalizeForMatch(pointer.quote),
          role: pointer.role ?? "support"
        }))
      })
    )
    .digest("hex");
}

// Builds deterministic evidence ref ids.
function deterministicEvidenceRefId(profileBuildRunId: string, evidence: CandidateEvidenceInsert): string {
  return `evidence_ref_${hashId(`${profileBuildRunId}:${deterministicEvidenceDedupeKey(profileBuildRunId, evidence)}`)}`;
}

// Builds a deterministic evidence dedupe key.
function deterministicEvidenceDedupeKey(profileBuildRunId: string, evidence: CandidateEvidenceInsert): string {
  return createHash("sha256")
    .update(
      stableStringify({
        profileBuildRunId,
        sourceDocumentId: evidence.sourceDocumentId,
        sourceMessageId: evidence.sourceMessageId,
        quote: evidence.quote,
        speakerRoleId: evidence.speakerRoleId,
        evidenceRole: evidence.evidenceRole
      })
    )
    .digest("hex");
}

// Builds deterministic observation ids for idempotent verification.
function deterministicObservationRecordId(
  profileBuildRunId: string,
  targetRoleKey: string,
  section: ProfileSection,
  observation: CandidateObservation
): string {
  return `observation_${hashId(buildCandidateDedupeKey(profileBuildRunId, targetRoleKey, section, observation))}`;
}

// Returns unique non-empty strings in insertion order.
function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

// Maps provider trace parse status to profile build step status.
function mapProviderParseStatusToStepStatus(parseStatus: ProviderTraceParseStatus): ProfileBuildStep["status"] {
  if (parseStatus === "parsed") {
    return "succeeded";
  }

  if (parseStatus === "rejected") {
    return "rejected";
  }

  return "failed";
}

// Validates that the merged document belongs to the requested save scope.
function assertPersonaDocumentScope(input: SavePersonaVersionRequest): void {
  if (
    input.personaDocument.workspaceId !== input.workspaceId ||
    input.personaDocument.targetRoleId !== input.targetRoleId ||
    input.personaDocument.personaCommitId.length === 0
  ) {
    throw new ProfileBuildRepositoryError("DOCUMENT_SCOPE_MISMATCH", "PersonaDocument scope does not match the version save request.");
  }
}

// Finds an existing version for the same target and document content hash.
async function findExistingVersionByHash(
  client: PoolClient,
  workspaceId: string,
  targetRoleId: string,
  documentHash: string
): Promise<{ commit: PersonaVersionCommit; document: PersonaDocument; head?: PersonaHead } | undefined> {
  const commitResult = await client.query<PersonaVersionCommitRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       commit_number AS "commitNumber",
       parent_commit_id AS "parentCommitId",
       trigger,
       source_manifest_hash AS "sourceManifestHash",
       profile_document_hash AS "profileDocumentHash",
       created_at AS "createdAt"
     FROM persona_version_commits
     WHERE workspace_id = $1 AND target_role_id = $2 AND profile_document_hash = $3`,
    [workspaceId, targetRoleId, documentHash]
  );
  const commitRow = commitResult.rows[0];
  if (commitRow === undefined) {
    return undefined;
  }

  const document = await getPersonaDocumentByCommit(client, workspaceId, targetRoleId, commitRow.id);
  const head = await getPersonaHead(client, workspaceId, targetRoleId);
  const result = {
    commit: mapPersonaVersionCommitRow(commitRow),
    document
  };

  return head === undefined ? result : { ...result, head };
}

// Inserts immutable commit metadata for a changed PersonaDocument.
async function insertPersonaVersionCommit(
  client: PoolClient,
  input: SavePersonaVersionRequest,
  documentHash: string,
  parentCommitId: string | undefined
): Promise<PersonaVersionCommit> {
  const commitNumber = await nextCommitNumber(client, input.workspaceId, input.targetRoleId);
  const sourceManifestHash = createHash("sha256").update(stableStringify(input.sourceManifest)).digest("hex");
  const result = await client.query<PersonaVersionCommitRow>(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, parent_commit_id, trigger, source_manifest_hash, profile_document_hash, source_manifest, profile_change_summary)
     VALUES ($1, $2, $3, $4, $5, 'conversation_profile_merge', $6, $7, $8::jsonb, $9::jsonb)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       commit_number AS "commitNumber",
       parent_commit_id AS "parentCommitId",
       trigger,
       source_manifest_hash AS "sourceManifestHash",
       profile_document_hash AS "profileDocumentHash",
       created_at AS "createdAt"`,
    [
      input.personaDocument.personaCommitId,
      input.workspaceId,
      input.targetRoleId,
      commitNumber,
      parentCommitId ?? null,
      sourceManifestHash,
      documentHash,
      JSON.stringify(input.sourceManifest),
      JSON.stringify(input.profileChangeSummary)
    ]
  );

  return mapPersonaVersionCommitRow(requiredFirstRow(result.rows, "persona version commit insert"));
}

// Inserts the commit-pinned PersonaDocument snapshot.
async function insertPersonaDocument(
  client: PoolClient,
  input: SavePersonaVersionRequest,
  documentHash: string
): Promise<PersonaDocument> {
  await client.query(
    `INSERT INTO persona_documents
       (id, workspace_id, target_role_id, persona_commit_id, document_version, role_profile, dialogue_style_profile, decision_action_profile, relationship_memories, topic_memories, document_hash)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11)`,
    [
      prefixedId("persona_doc"),
      input.workspaceId,
      input.targetRoleId,
      input.personaDocument.personaCommitId,
      input.documentVersion,
      JSON.stringify(input.personaDocument.roleProfile),
      JSON.stringify(input.personaDocument.dialogueStyleProfile),
      JSON.stringify(input.personaDocument.decisionActionProfile),
      JSON.stringify(input.personaDocument.relationshipMemories),
      JSON.stringify(input.personaDocument.topicMemories),
      documentHash
    ]
  );

  return getPersonaDocumentByCommit(client, input.workspaceId, input.targetRoleId, input.personaDocument.personaCommitId);
}

// Upserts the active head pointer after a successful version save.
async function upsertPersonaHead(client: PoolClient, workspaceId: string, targetRoleId: string, commitId: string): Promise<PersonaHead> {
  const result = await client.query<PersonaHeadRow>(
    `INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id)
     VALUES ($1, $2, $3)
     ON CONFLICT (workspace_id, target_role_id) DO UPDATE
       SET active_commit_id = EXCLUDED.active_commit_id,
           updated_at = now()
     RETURNING
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       active_commit_id AS "activeCommitId",
       updated_at AS "updatedAt"`,
    [workspaceId, targetRoleId, commitId]
  );

  return mapPersonaHeadRow(requiredFirstRow(result.rows, "persona head upsert"));
}

// Inserts the audit row for a profile-merge-finalized head movement.
async function insertHeadMovementAudit(
  client: PoolClient,
  input: SavePersonaVersionRequest,
  fromCommitId: string | undefined
): Promise<string> {
  const id = prefixedId("head_audit");
  await client.query(
    `INSERT INTO persona_head_move_audits
       (id, workspace_id, target_role_id, from_commit_id, to_commit_id, reason, requested_by)
     VALUES ($1, $2, $3, $4, $5, 'profile_merge_finalize', 'system')`,
    [id, input.workspaceId, input.targetRoleId, fromCommitId ?? null, input.personaDocument.personaCommitId]
  );

  return id;
}

// Reads an existing persona commit in the requested workspace and target role.
async function getPersonaCommitById(
  client: PoolClient,
  workspaceId: string,
  targetRoleId: string,
  commitId: string
): Promise<PersonaVersionCommit> {
  const result = await client.query<PersonaVersionCommitRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       commit_number AS "commitNumber",
       parent_commit_id AS "parentCommitId",
       trigger,
       source_manifest_hash AS "sourceManifestHash",
       profile_document_hash AS "profileDocumentHash",
       created_at AS "createdAt"
     FROM persona_version_commits
     WHERE workspace_id = $1 AND target_role_id = $2 AND id = $3`,
    [workspaceId, targetRoleId, commitId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new ProfileBuildRepositoryError("PERSONA_COMMIT_NOT_FOUND", `Persona commit '${commitId}' was not found.`);
  }

  return mapPersonaVersionCommitRow(row);
}

// Inserts the audit row for a user/admin restore head movement.
async function insertRestoreHeadMovementAudit(
  client: PoolClient,
  input: RestorePersonaHeadRequest,
  fromCommitId: string | undefined
): Promise<HeadMovementAudit> {
  const result = await client.query<HeadMovementAuditRow>(
    `INSERT INTO persona_head_move_audits
       (id, workspace_id, target_role_id, from_commit_id, to_commit_id, reason, requested_by)
     VALUES ($1, $2, $3, $4, $5, 'restore', $6)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       from_commit_id AS "fromCommitId",
       to_commit_id AS "toCommitId",
       reason,
       requested_by AS "requestedBy",
       created_at AS "createdAt"`,
    [prefixedId("head_audit"), input.workspaceId, input.targetRoleId, fromCommitId ?? null, input.toCommitId, input.requestedBy]
  );

  return mapHeadMovementAuditRow(requiredFirstRow(result.rows, "restore head movement audit insert"));
}

// Rejects retention cleanup before the build has finished successfully.
function assertRunCompletedForRetention(run: ProfileBuildRun): void {
  if (run.status !== "completed" && run.status !== "completed_no_delta") {
    throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_READY", `Profile build run '${run.id}' is not completed.`);
  }
}

// Second line of Architecture 06 §7 double-insurance: forbids discarding raw source when any section is
// failed_provider/failed_validation, so a run that reaches retention with a failed section (which may still
// need re-extraction) cannot silently lose its evidence. The worker skip is the first line.
function assertNoFailedSectionForRetention(run: ProfileBuildRun, sectionStatuses: ProfileBuildSectionStatusMap): void {
  const failedSections = Object.entries(sectionStatuses)
    .filter(([, status]) => status === "failed_provider" || status === "failed_validation")
    .map(([section]) => section);
  if (failedSections.length > 0) {
    throw new ProfileBuildRepositoryError(
      "PROFILE_BUILD_RUN_NOT_READY",
      `Profile build run '${run.id}' has failed sections (${failedSections.join(", ")}); retention discard is forbidden while sections may need re-extraction.`
    );
  }
}

// Marks discard-after-merge sources discarded and clears their raw storage pointer.
async function markDiscardableSources(client: PoolClient, run: ProfileBuildRun): Promise<string[]> {
  const result = await client.query<{ id: string }>(
    `UPDATE source_documents
        SET lifecycle_status = 'discarded',
            storage_uri = NULL,
            updated_at = now()
      WHERE workspace_id = $1
        AND id = ANY($2::text[])
        AND retention_policy = 'discard_after_successful_merge'
        AND lifecycle_status <> 'discarded'
      RETURNING id`,
    [run.workspaceId, run.sourceDocumentIds]
  );

  return result.rows.map((row) => row.id);
}

// Redacts canonical message text for discarded source documents while preserving row identity.
async function redactCanonicalMessages(client: PoolClient, workspaceId: string, sourceDocumentIds: string[]): Promise<number> {
  if (sourceDocumentIds.length === 0) {
    return 0;
  }

  const result = await client.query(
    `UPDATE canonical_conversation_messages
        SET text = $3,
            retention_expires_at = now()
      WHERE workspace_id = $1 AND source_document_id = ANY($2::text[])`,
    [workspaceId, sourceDocumentIds, discardedCanonicalMessageText]
  );

  return result.rowCount ?? 0;
}

// Updates the profile build run final status and summary. B3+ widens the writable terminal set with
// `completed_partial` (role_profile ok but a non-core section failed) and, defensively, `failed`.
async function updateProfileBuildRunFinalStatus(
  client: PoolClient,
  run: ProfileBuildRun,
  status: "completed" | "completed_no_delta" | "completed_partial" | "failed",
  resultSummary: Record<string, unknown>
): Promise<ProfileBuildRun> {
  // Status guard (task 086 D6): a lease-reclaim race can move the run to failed before the worker writes
  // the final status; the guard rejects a resurrecting write while still admitting the legitimate
  // completed -> completed_partial finalize upgrade (failed/cancelled excluded). 0 rows => already terminal,
  // and the caller's transaction rolls back so version/head/block writes are atomically undone.
  const result = await client.query<ProfileBuildRunRow>(
    `UPDATE profile_build_runs
        SET status = $1,
            result_summary = $2::jsonb,
            updated_at = now()
      WHERE workspace_id = $3 AND id = $4
        AND status IN ('queued', 'running', 'completed', 'completed_no_delta', 'completed_partial')
      RETURNING
        id,
        workspace_id AS "workspaceId",
        source_document_ids AS "sourceDocumentIds",
        target_role_ids AS "targetRoleIds",
        context_role_ids AS "contextRoleIds",
        other_role_ids AS "otherRoleIds",
        status,
        policy_version AS "policyVersion",
        prompt_version AS "promptVersion",
        model_ref AS "modelRef",
        result_summary AS "resultSummary",
        warnings,
        created_at AS "createdAt",
        updated_at AS "updatedAt"`,
    [status, JSON.stringify(resultSummary), run.workspaceId, run.id]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new ProfileBuildRepositoryError(
      "PROFILE_BUILD_RUN_ALREADY_TERMINAL",
      `Profile build run '${run.id}' already reached a terminal status and cannot be finalized.`
    );
  }

  return mapProfileBuildRunRow(row);
}

// Read-time terminal guard (task 086 D6): rejects a final write against a run already reclaimed to
// failed/cancelled before any product rows are written. The SQL guard on updateProfileBuildRunFinalStatus
// is the TOCTOU backstop; completed* runs are allowed (finalize may upgrade completed -> completed_partial).
function assertRunNotTerminal(run: ProfileBuildRun): void {
  if (run.status === "failed" || run.status === "cancelled") {
    throw new ProfileBuildRepositoryError(
      "PROFILE_BUILD_RUN_ALREADY_TERMINAL",
      `Profile build run '${run.id}' already reached terminal status '${run.status}'.`
    );
  }
}

// Resolves the terminal-status upgrade implied by per-section outcomes (Architecture 05 §3), or
// undefined to leave the save-set status unchanged. role_profile failure forces `failed`; any other
// failed_* section (with role_profile ok) forces `completed_partial` regardless of merge delta.
function resolveFinalizeRunStatusUpgrade(
  sectionStatuses: ProfileBuildSectionStatusMap | undefined
): "completed_partial" | "failed" | undefined {
  if (sectionStatuses === undefined) {
    return undefined;
  }

  const roleProfileStatus = sectionStatuses.role_profile;
  if (roleProfileStatus === "failed_provider" || roleProfileStatus === "failed_validation") {
    return "failed";
  }

  const hasFailedSection = Object.values(sectionStatuses).some(
    (status) => status === "failed_provider" || status === "failed_validation"
  );

  return hasFailedSection ? "completed_partial" : undefined;
}

// Updates the run summary without changing its final status.
async function updateProfileBuildRunResultSummary(
  client: PoolClient,
  run: ProfileBuildRun,
  resultSummary: Record<string, unknown>
): Promise<ProfileBuildRun> {
  const result = await client.query<ProfileBuildRunRow>(
    `UPDATE profile_build_runs
        SET result_summary = $1::jsonb,
            updated_at = now()
      WHERE workspace_id = $2 AND id = $3
      RETURNING
        id,
        workspace_id AS "workspaceId",
        source_document_ids AS "sourceDocumentIds",
        target_role_ids AS "targetRoleIds",
        context_role_ids AS "contextRoleIds",
        other_role_ids AS "otherRoleIds",
        status,
        policy_version AS "policyVersion",
        prompt_version AS "promptVersion",
        model_ref AS "modelRef",
        result_summary AS "resultSummary",
        warnings,
        created_at AS "createdAt",
        updated_at AS "updatedAt"`,
    [JSON.stringify(resultSummary), run.workspaceId, run.id]
  );

  return mapProfileBuildRunRow(requiredFirstRow(result.rows, "profile build run summary update"));
}

// Upserts save-version step and toolcall summaries for Trace Console.
async function upsertVersionSaveTrace(
  client: PoolClient,
  run: ProfileBuildRun,
  status: ProfileBuildStep["status"],
  outputSummary: Record<string, unknown>
): Promise<void> {
  await upsertProfileBuildStep(client, {
    id: deterministicStepId(run.id, "save_persona_version"),
    run,
    stepName: "save_persona_version",
    status,
    inputRef: { profileBuildRunId: run.id },
    outputSummary,
    markFinished: true
  });
  await upsertWorkflowToolCall(client, run, {
    toolName: "save_persona_version",
    toolKind: "version_save",
    status,
    outputSummary
  });
}

// Reads the current active head when one exists.
async function getPersonaHead(client: PoolClient, workspaceId: string, targetRoleId: string): Promise<PersonaHead | undefined> {
  const result = await client.query<PersonaHeadRow>(
    `SELECT
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       active_commit_id AS "activeCommitId",
       updated_at AS "updatedAt"
     FROM persona_heads
     WHERE workspace_id = $1 AND target_role_id = $2`,
    [workspaceId, targetRoleId]
  );
  const row = result.rows[0];

  return row === undefined ? undefined : mapPersonaHeadRow(row);
}

// Reads one PersonaDocument by commit id.
async function getPersonaDocumentByCommit(
  client: PoolClient,
  workspaceId: string,
  targetRoleId: string,
  commitId: string
): Promise<PersonaDocument> {
  const result = await client.query<PersonaDocumentRow>(
    `SELECT
       workspace_id AS "workspaceId",
       target_role_id AS "targetRoleId",
       persona_commit_id AS "personaCommitId",
       role_profile AS "roleProfile",
       dialogue_style_profile AS "dialogueStyleProfile",
       decision_action_profile AS "decisionActionProfile",
       relationship_memories AS "relationshipMemories",
       topic_memories AS "topicMemories"
     FROM persona_documents
     WHERE workspace_id = $1 AND target_role_id = $2 AND persona_commit_id = $3`,
    [workspaceId, targetRoleId, commitId]
  );

  return mapPersonaDocumentRow(requiredFirstRow(result.rows, "persona document lookup"));
}

// Calculates the next per-target commit number.
async function nextCommitNumber(client: PoolClient, workspaceId: string, targetRoleId: string): Promise<number> {
  const result = await client.query<{ nextCommitNumber: number }>(
    `SELECT COALESCE(MAX(commit_number), 0)::int + 1 AS "nextCommitNumber"
     FROM persona_version_commits
     WHERE workspace_id = $1 AND target_role_id = $2`,
    [workspaceId, targetRoleId]
  );

  return result.rows[0]?.nextCommitNumber ?? 1;
}

// Reads the recent tone pattern ids from this build's free-form profileChangeSummary (ADR-019 B2).
function extractRecentTonePatternIds(profileChangeSummary: Record<string, unknown>): string[] {
  const raw = profileChangeSummary.recentTonePatternIds;
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.filter((value): value is string => typeof value === "string" && value.length > 0);
}

// Inserts or updates the worker start step using a deterministic step id.
async function upsertStartedStep(client: PoolClient, run: ProfileBuildRun): Promise<ProfileBuildStep> {
  return upsertProfileBuildStep(client, {
    id: deterministicStepId(run.id, "start_profile_build"),
    run,
    stepName: "start_profile_build",
    status: "succeeded",
    inputRef: { profileBuildRunId: run.id },
    outputSummary: { runStatus: run.status },
    markFinished: true
  });
}

// Inserts idempotent skeleton workflow tool calls for later workflow phases. The skeleton is
// first-write-only: a queue redelivery re-runs markProfileBuildStarted after phases already wrote
// terminal tool-call statuses, so overwriting here would downgrade succeeded/skipped rows back to
// queued on trace surfaces that the short-circuit paths never rewrite (B4 review finding).
async function upsertWorkflowToolCallSkeleton(client: PoolClient, run: ProfileBuildRun): Promise<WorkflowToolCall[]> {
  const skeleton: Array<{
    toolName: string;
    toolKind: WorkflowToolKind;
    status: ProfileBuildStep["status"];
    outputSummary: Record<string, unknown>;
  }> = [
    { toolName: "bind_source_speakers", toolKind: "speaker_binding", status: "succeeded", outputSummary: { ready: true } },
    { toolName: "classify_roles", toolKind: "role_classification", status: "succeeded", outputSummary: { ready: true } },
    { toolName: "start_profile_build", toolKind: "trace", status: "succeeded", outputSummary: { runStatus: run.status } },
    { toolName: "extract_profile_patch", toolKind: "extract", status: "queued", outputSummary: {} },
    { toolName: "verify_candidate_signals", toolKind: "trace", status: "queued", outputSummary: {} },
    { toolName: "merge_profile_patch", toolKind: "merge", status: "queued", outputSummary: {} },
    { toolName: "save_persona_version", toolKind: "version_save", status: "queued", outputSummary: {} },
    { toolName: "retention_cleanup", toolKind: "trace", status: "queued", outputSummary: {} },
    { toolName: "write_trace", toolKind: "trace", status: "queued", outputSummary: {} }
  ];
  const rows: WorkflowToolCall[] = [];

  for (const tool of skeleton) {
    rows.push(await insertWorkflowToolCallIfAbsent(client, run, tool));
  }

  return rows;
}

// Inserts one skeleton workflow tool call only when absent, preserving any status a later phase
// already persisted (read-back keeps the return value stable on replay).
async function insertWorkflowToolCallIfAbsent(
  client: PoolClient,
  run: ProfileBuildRun,
  input: {
    toolName: string;
    toolKind: WorkflowToolKind;
    status: ProfileBuildStep["status"];
    outputSummary: Record<string, unknown>;
  }
): Promise<WorkflowToolCall> {
  const idempotencyKey = `profile-build:${run.id}:${input.toolName}`;
  const columns = `
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       tool_name AS "toolName",
       tool_kind AS "toolKind",
       input_summary AS "inputSummary",
       output_summary AS "outputSummary",
       status,
       idempotency_key AS "idempotencyKey",
       created_at AS "createdAt"`;
  const inserted = await client.query<WorkflowToolCallRow>(
    `INSERT INTO workflow_tool_calls
       (id, workspace_id, profile_build_run_id, tool_name, tool_kind, input_summary, output_summary, status, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING ${columns}`,
    [
      deterministicToolCallId(run.id, input.toolName),
      run.workspaceId,
      run.id,
      input.toolName,
      input.toolKind,
      JSON.stringify({ profileBuildRunId: run.id }),
      JSON.stringify(input.outputSummary),
      input.status,
      idempotencyKey
    ]
  );
  if (inserted.rows.length > 0) {
    return mapWorkflowToolCallRow(requiredFirstRow(inserted.rows, "workflow tool call skeleton insert"));
  }
  const existing = await client.query<WorkflowToolCallRow>(
    `SELECT ${columns} FROM workflow_tool_calls WHERE workspace_id = $1 AND idempotency_key = $2`,
    [run.workspaceId, idempotencyKey]
  );

  return mapWorkflowToolCallRow(requiredFirstRow(existing.rows, "workflow tool call skeleton read-back"));
}

// Inserts or updates one profile build step by deterministic id.
async function upsertProfileBuildStep(
  client: PoolClient,
  input: {
    id: string;
    run: ProfileBuildRun;
    stepName: string;
    status: ProfileBuildStep["status"];
    inputRef: Record<string, unknown>;
    outputSummary: Record<string, unknown>;
    markFinished: boolean;
  }
): Promise<ProfileBuildStep> {
  const result = await client.query<ProfileBuildStepRow>(
    `INSERT INTO profile_build_steps
       (id, workspace_id, profile_build_run_id, step_name, status, input_ref, output_summary, started_at, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, now(), CASE WHEN $8 THEN now() ELSE NULL END)
     ON CONFLICT (id) DO UPDATE
       SET status = EXCLUDED.status,
           input_ref = EXCLUDED.input_ref,
           output_summary = EXCLUDED.output_summary,
           started_at = COALESCE(profile_build_steps.started_at, EXCLUDED.started_at),
           finished_at = COALESCE(profile_build_steps.finished_at, EXCLUDED.finished_at)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       step_name AS "stepName",
       status,
       input_ref AS "inputRef",
       output_summary AS "outputSummary",
       error_summary AS "errorSummary",
       started_at AS "startedAt",
       finished_at AS "finishedAt",
       created_at AS "createdAt"`,
    [
      input.id,
      input.run.workspaceId,
      input.run.id,
      input.stepName,
      input.status,
      JSON.stringify(input.inputRef),
      JSON.stringify(input.outputSummary),
      input.markFinished
    ]
  );

  return mapProfileBuildStepRow(requiredFirstRow(result.rows, "profile build step upsert"));
}

// Returns whether a per-section extraction status is a success terminal (drives the section step's
// succeeded/failed status). extracted/empty_no_evidence succeed; the two failed_* states fail.
function isSucceededSectionStatus(status: ProfileBuildSectionStatus): boolean {
  return status === "extracted" || status === "empty_no_evidence";
}

// Derives the partial per-section extraction status map from durable section-step rows (B4+). Single
// source of truth shared by getProfileBuildSectionStatusMap, the rollup terminal decision, and the
// retention discard guard, so all three read the same persisted state (recompute-from-rows keeps replay
// convergent). Each `extract_profile_patch:{section}` step that exists and whose output_summary.sectionStatus
// is a valid ProfileBuildSectionStatus contributes {section: status}; absent/unstarted sections are omitted
// (partial map — role_profile fail-fast can short-circuit the rest). The map is validated before returning.
async function deriveProfileBuildSectionStatusMap(client: PoolClient, run: ProfileBuildRun): Promise<ProfileBuildSectionStatusMap> {
  const map: Partial<Record<ProfileSection, ProfileBuildSectionStatus>> = {};
  for (const section of profileSectionOrder) {
    const step = await getProfileBuildStep(client, {
      workspaceId: run.workspaceId,
      profileBuildRunId: run.id,
      stepName: profileBuildSectionStepName(section)
    });
    if (step === undefined) {
      continue;
    }
    const parsed = profileBuildSectionStatusSchema.safeParse(step.outputSummary.sectionStatus);
    if (parsed.success) {
      map[section] = parsed.data;
    }
  }

  return profileBuildSectionStatusMapSchema.parse(map);
}

// Resolves the aggregate `extract_profile_patch` rollup step's terminal status from the durable section
// status map (B4+). role_profile is the core domain: its failure — or its absence (never attempted, or
// short-circuited before any section recorded) — fails the rollup. Any other failed_* section keeps the
// rollup succeeded, because that gap stays visible per-section and drives completed_partial at run level.
function resolveSectionRollupStepStatus(sectionStatuses: ProfileBuildSectionStatusMap): "succeeded" | "failed" {
  const roleProfileStatus = sectionStatuses.role_profile;
  if (roleProfileStatus === undefined || roleProfileStatus === "failed_provider" || roleProfileStatus === "failed_validation") {
    return "failed";
  }

  return "succeeded";
}

// Creates one queued per-section extraction step if it does not already exist. ON CONFLICT DO NOTHING
// (never DO UPDATE) so re-running ensure after a section has progressed is a no-op that preserves its
// current lifecycle state; queued steps carry a started_at to match the skeleton convention.
async function insertSectionExtractionStepIfAbsent(
  client: PoolClient,
  run: ProfileBuildRun,
  section: ProfileSection
): Promise<ProfileBuildStep> {
  const stepName = profileBuildSectionStepName(section);
  await client.query(
    `INSERT INTO profile_build_steps
       (id, workspace_id, profile_build_run_id, step_name, status, input_ref, output_summary, started_at, finished_at)
     VALUES ($1, $2, $3, $4, 'queued', $5::jsonb, '{}'::jsonb, now(), NULL)
     ON CONFLICT (id) DO NOTHING`,
    [deterministicStepId(run.id, stepName), run.workspaceId, run.id, stepName, JSON.stringify({ profileBuildRunId: run.id, section })]
  );
  const step = await getProfileBuildStep(client, { workspaceId: run.workspaceId, profileBuildRunId: run.id, stepName });
  if (step === undefined) {
    throw new Error(`Expected section extraction step '${stepName}' to exist after ensure.`);
  }

  return step;
}

// Writes one per-section extraction step to its terminal state by deterministic id (replay-safe upsert).
// Unlike the generic step upsert this also persists error_summary for failed_* sections; started_at and
// finished_at are COALESCE-preserved so the first honest timestamps survive replay.
async function upsertSectionExtractionResultStep(
  client: PoolClient,
  run: ProfileBuildRun,
  section: ProfileSection,
  status: "succeeded" | "failed",
  outputSummary: Record<string, unknown>,
  errorSummary: Record<string, unknown> | undefined
): Promise<ProfileBuildStep> {
  const stepName = profileBuildSectionStepName(section);
  const result = await client.query<ProfileBuildStepRow>(
    `INSERT INTO profile_build_steps
       (id, workspace_id, profile_build_run_id, step_name, status, input_ref, output_summary, error_summary, started_at, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, now(), now())
     ON CONFLICT (id) DO UPDATE
       SET status = EXCLUDED.status,
           output_summary = EXCLUDED.output_summary,
           error_summary = EXCLUDED.error_summary,
           started_at = COALESCE(profile_build_steps.started_at, EXCLUDED.started_at),
           finished_at = COALESCE(profile_build_steps.finished_at, EXCLUDED.finished_at)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       step_name AS "stepName",
       status,
       input_ref AS "inputRef",
       output_summary AS "outputSummary",
       error_summary AS "errorSummary",
       started_at AS "startedAt",
       finished_at AS "finishedAt",
       created_at AS "createdAt"`,
    [
      deterministicStepId(run.id, stepName),
      run.workspaceId,
      run.id,
      stepName,
      status,
      JSON.stringify({ profileBuildRunId: run.id, section }),
      JSON.stringify(outputSummary),
      errorSummary === undefined ? null : JSON.stringify(errorSummary)
    ]
  );

  return mapProfileBuildStepRow(requiredFirstRow(result.rows, "section extraction step upsert"));
}

// Inserts or updates one workflow toolcall skeleton row by idempotency key.
async function upsertWorkflowToolCall(
  client: PoolClient,
  run: ProfileBuildRun,
  input: {
    toolName: string;
    toolKind: WorkflowToolKind;
    status: ProfileBuildStep["status"];
    outputSummary: Record<string, unknown>;
  }
): Promise<WorkflowToolCall> {
  const idempotencyKey = `profile-build:${run.id}:${input.toolName}`;
  const result = await client.query<WorkflowToolCallRow>(
    `INSERT INTO workflow_tool_calls
       (id, workspace_id, profile_build_run_id, tool_name, tool_kind, input_summary, output_summary, status, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
     ON CONFLICT (workspace_id, idempotency_key) DO UPDATE
       SET output_summary = EXCLUDED.output_summary,
           status = EXCLUDED.status
     RETURNING
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       tool_name AS "toolName",
       tool_kind AS "toolKind",
       input_summary AS "inputSummary",
       output_summary AS "outputSummary",
       status,
       idempotency_key AS "idempotencyKey",
       created_at AS "createdAt"`,
    [
      deterministicToolCallId(run.id, input.toolName),
      run.workspaceId,
      run.id,
      input.toolName,
      input.toolKind,
      JSON.stringify({ profileBuildRunId: run.id }),
      JSON.stringify(input.outputSummary),
      input.status,
      idempotencyKey
    ]
  );

  return mapWorkflowToolCallRow(requiredFirstRow(result.rows, "workflow tool call upsert"));
}

// Appends one per-section extraction workflow tool-call row (B3+). Uses the append key form
// `profile-build:{runId}:{section}:{seq}:{toolName}` with ON CONFLICT DO NOTHING (not the overwrite
// upsert), so a loop can record multiple ordered calls of the same tool name and a replay of an
// already-recorded call is a no-op; the existing row is read back for a stable return value.
async function appendSectionWorkflowToolCall(
  client: PoolClient,
  run: ProfileBuildRun,
  section: ProfileSection,
  toolCall: ProfileSectionExtractionToolCallInput
): Promise<WorkflowToolCall> {
  const idempotencyKey = `profile-build:${run.id}:${section}:${toolCall.seq}:${toolCall.toolName}`;
  const columns = `
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       tool_name AS "toolName",
       tool_kind AS "toolKind",
       input_summary AS "inputSummary",
       output_summary AS "outputSummary",
       status,
       idempotency_key AS "idempotencyKey",
       created_at AS "createdAt"`;
  const inserted = await client.query<WorkflowToolCallRow>(
    `INSERT INTO workflow_tool_calls
       (id, workspace_id, profile_build_run_id, tool_name, tool_kind, input_summary, output_summary, status, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING ${columns}`,
    [
      `workflow_tool_${hashId(idempotencyKey)}`,
      run.workspaceId,
      run.id,
      toolCall.toolName,
      toolCall.toolKind,
      JSON.stringify(toolCall.inputSummary ?? { profileBuildRunId: run.id, section, seq: toolCall.seq }),
      JSON.stringify(toolCall.outputSummary),
      toolCall.status,
      idempotencyKey
    ]
  );
  const insertedRow = inserted.rows[0];
  if (insertedRow !== undefined) {
    return mapWorkflowToolCallRow(insertedRow);
  }

  const existing = await client.query<WorkflowToolCallRow>(
    `SELECT ${columns} FROM workflow_tool_calls WHERE workspace_id = $1 AND idempotency_key = $2`,
    [run.workspaceId, idempotencyKey]
  );

  return mapWorkflowToolCallRow(requiredFirstRow(existing.rows, "append workflow tool call read"));
}

// Reads one workflow tool call by its workspace-scoped idempotency key. Used by markRetentionCleanupSkipped
// to return the already-terminal retention tool call unchanged instead of re-writing (or downgrading) it.
async function getWorkflowToolCallByKey(client: PoolClient, workspaceId: string, idempotencyKey: string): Promise<WorkflowToolCall> {
  const result = await client.query<WorkflowToolCallRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       tool_name AS "toolName",
       tool_kind AS "toolKind",
       input_summary AS "inputSummary",
       output_summary AS "outputSummary",
       status,
       idempotency_key AS "idempotencyKey",
       created_at AS "createdAt"
     FROM workflow_tool_calls
     WHERE workspace_id = $1 AND idempotency_key = $2`,
    [workspaceId, idempotencyKey]
  );

  return mapWorkflowToolCallRow(requiredFirstRow(result.rows, "workflow tool call read by key"));
}

// Reads one profile build step by name within a workspace-scoped run.
async function getProfileBuildStep(client: PoolClient, input: GetProfileBuildStepInput): Promise<ProfileBuildStep | undefined> {
  const result = await client.query<ProfileBuildStepRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       step_name AS "stepName",
       status,
       input_ref AS "inputRef",
       output_summary AS "outputSummary",
       error_summary AS "errorSummary",
       started_at AS "startedAt",
       finished_at AS "finishedAt",
       created_at AS "createdAt"
     FROM profile_build_steps
     WHERE workspace_id = $1 AND profile_build_run_id = $2 AND step_name = $3`,
    [input.workspaceId, input.profileBuildRunId, input.stepName]
  );
  const row = result.rows[0];
  return row === undefined ? undefined : mapProfileBuildStepRow(row);
}

// Transitions one step from queued to running with a real started_at; the WHERE status = 'queued'
// guard is the entire idempotency protection, so callers can invoke this unconditionally on every
// delivery attempt without pre-checking current status.
async function markStepRunningIfQueued(client: Queryable, input: GetProfileBuildStepInput): Promise<ProfileBuildStep | undefined> {
  const result = await client.query<ProfileBuildStepRow>(
    `UPDATE profile_build_steps
        SET status = 'running',
            started_at = now()
      WHERE workspace_id = $1 AND profile_build_run_id = $2 AND step_name = $3 AND status = 'queued'
      RETURNING
        id,
        workspace_id AS "workspaceId",
        profile_build_run_id AS "profileBuildRunId",
        step_name AS "stepName",
        status,
        input_ref AS "inputRef",
        output_summary AS "outputSummary",
        error_summary AS "errorSummary",
        started_at AS "startedAt",
        finished_at AS "finishedAt",
        created_at AS "createdAt"`,
    [input.workspaceId, input.profileBuildRunId, input.stepName]
  );
  const row = result.rows[0];
  return row === undefined ? undefined : mapProfileBuildStepRow(row);
}

// Lists profile build steps for a run in trace order.
async function listProfileBuildSteps(client: PoolClient, profileBuildRunId: string): Promise<ProfileBuildStep[]> {
  const result = await client.query<ProfileBuildStepRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       profile_build_run_id AS "profileBuildRunId",
       step_name AS "stepName",
       status,
       input_ref AS "inputRef",
       output_summary AS "outputSummary",
       error_summary AS "errorSummary",
       started_at AS "startedAt",
       finished_at AS "finishedAt",
       created_at AS "createdAt"
     FROM profile_build_steps
     WHERE profile_build_run_id = $1
     ORDER BY created_at ASC, step_name ASC`,
    [profileBuildRunId]
  );

  return result.rows.map(mapProfileBuildStepRow);
}

// Verifies the workspace exists.
async function assertWorkspaceExists(queryable: Queryable, workspaceId: string): Promise<void> {
  const result = await queryable.query<{ id: string }>("SELECT id FROM workspaces WHERE id = $1", [workspaceId]);
  if (result.rows[0] === undefined) {
    throw new ProfileBuildRepositoryError("WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
  }
}

// Rejects a new start while another run is queued/running for the workspace (single-flight).
// A plain SELECT suffices for the friendly-error path; the insert-insert race is closed by
// the profile_build_runs_workspace_single_flight_idx partial unique index (23505 fallback). No
// FOR UPDATE: in that race there is no committed in-flight row yet to lock, so a row lock cannot
// serialize the two inserts — the partial unique index is the authoritative arbiter.
async function assertNoInFlightProfileBuildRun(client: PoolClient, workspaceId: string): Promise<void> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM profile_build_runs WHERE workspace_id = $1 AND status IN ('queued','running') LIMIT 1",
    [workspaceId]
  );
  const inFlight = result.rows[0];
  if (inFlight !== undefined) {
    throw new ProfileBuildRepositoryError(
      "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT",
      `Profile build run '${inFlight.id}' is already queued or running for this workspace.`
    );
  }
}

// Maps a single-flight partial-unique-index violation (23505 on profile_build_runs_workspace_single_flight_idx)
// to the typed PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT error so a lost insert-insert race converges on the same
// code as the transaction-local pre-check. The constraint is matched by substring (0006/transfer pattern).
// The originating transaction is already rolled back, so the surviving in-flight runId is re-read on a fresh
// pooled connection for the diagnostic message; a failed best-effort re-read degrades to a runId-less message.
async function mapSingleFlightUniqueViolation(error: unknown, pool: Pool, workspaceId: string): Promise<unknown> {
  if (typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505") {
    const constraint = (error as { constraint?: unknown }).constraint;
    if (typeof constraint === "string" && constraint.startsWith("profile_build_runs") && constraint.includes("single_flight")) {
      let inFlightId: string | undefined;
      try {
        const survivor = await pool.query<{ id: string }>(
          "SELECT id FROM profile_build_runs WHERE workspace_id = $1 AND status IN ('queued','running') LIMIT 1",
          [workspaceId]
        );
        inFlightId = survivor.rows[0]?.id;
      } catch {
        inFlightId = undefined;
      }
      const message =
        inFlightId !== undefined
          ? `Profile build run '${inFlightId}' is already queued or running for this workspace.`
          : "A profile build run is already queued or running for this workspace.";
      return new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT", message);
    }
  }
  return error;
}

// Verifies selected source documents exist and are parsed enough for build input.
async function assertSourceDocumentsReady(client: PoolClient, workspaceId: string, sourceDocumentIds: string[]): Promise<void> {
  const result = await client.query<{
    extractableMessageCount: number;
    id: string;
    lifecycleStatus: string;
    parseStatus: string;
  }>(
    `SELECT
        sd.id,
        sd.parse_status AS "parseStatus",
        sd.lifecycle_status AS "lifecycleStatus",
        count(ccm.id) FILTER (WHERE ccm.text <> $3)::int AS "extractableMessageCount"
       FROM source_documents sd
       LEFT JOIN canonical_conversation_messages ccm
         ON ccm.workspace_id = sd.workspace_id
        AND ccm.source_document_id = sd.id
      WHERE sd.workspace_id = $1 AND sd.id = ANY($2::text[])
      GROUP BY sd.id`,
    [workspaceId, sourceDocumentIds, discardedCanonicalMessageText]
  );
  const byId = new Map(result.rows.map((row) => [row.id, row]));

  for (const sourceDocumentId of sourceDocumentIds) {
    const source = byId.get(sourceDocumentId);
    if (source === undefined || (source.parseStatus !== "parsed" && source.parseStatus !== "warning")) {
      throw new ProfileBuildRepositoryError("SOURCE_DOCUMENT_NOT_READY", `Source document '${sourceDocumentId}' is not ready.`);
    }
    if (source.lifecycleStatus === "discarded") {
      throw new ProfileBuildRepositoryError(
        "SOURCE_DOCUMENT_NOT_READY",
        `Source document '${sourceDocumentId}' has already been discarded after a successful Profile Build. Re-upload the source before starting another build.`
      );
    }
    if (source.lifecycleStatus === "failed" || source.extractableMessageCount <= 0) {
      throw new ProfileBuildRepositoryError("SOURCE_DOCUMENT_NOT_READY", `Source document '${sourceDocumentId}' has no extractable canonical message text.`);
    }
  }
}

// Verifies every source speaker for selected source documents has a confirmed binding.
async function assertSpeakerBindingsComplete(client: PoolClient, workspaceId: string, sourceDocumentIds: string[]): Promise<void> {
  const result = await client.query<{ sourceSpeakerId: string }>(
    `SELECT ss.id AS "sourceSpeakerId"
       FROM source_speakers ss
       LEFT JOIN speaker_role_bindings b
         ON b.workspace_id = ss.workspace_id
        AND b.source_document_id = ss.source_document_id
        AND b.source_speaker_id = ss.id
        AND b.status = 'confirmed'
      WHERE ss.workspace_id = $1
        AND ss.source_document_id = ANY($2::text[])
        AND b.id IS NULL
      LIMIT 1`,
    [workspaceId, sourceDocumentIds]
  );

  if (result.rows[0] !== undefined) {
    throw new ProfileBuildRepositoryError("SPEAKER_BINDING_INCOMPLETE", "Every source speaker must have a confirmed binding.");
  }
}

// Verifies role ids belong to the workspace and match the requested profile class bucket.
async function assertRoleClass(
  client: PoolClient,
  workspaceId: string,
  roleIds: string[],
  expectedClass: "target" | "context" | "other"
): Promise<void> {
  if (roleIds.length === 0) {
    return;
  }

  const result = await client.query<{ id: string; profileClass: string }>(
    `SELECT id, profile_class AS "profileClass"
       FROM workspace_roles
      WHERE workspace_id = $1 AND id = ANY($2::text[])`,
    [workspaceId, roleIds]
  );
  const byId = new Map(result.rows.map((row) => [row.id, row.profileClass]));

  for (const roleId of roleIds) {
    if (byId.get(roleId) !== expectedClass) {
      throw new ProfileBuildRepositoryError("ROLE_CLASS_MISMATCH", `Role '${roleId}' is not classified as ${expectedClass}.`);
    }
  }
}

// Builds the deterministic BullMQ job id for a profile build run.
function deterministicProfileBuildJobId(profileBuildRunId: string): string {
  const digest = createHash("sha256").update(`profile-build:${profileBuildRunId}`).digest("hex").slice(0, 32);
  return `pm_profile_build_${digest}`;
}

// Builds a deterministic profile build step id.
function deterministicStepId(profileBuildRunId: string, stepName: string): string {
  return `profile_step_${hashId(`${profileBuildRunId}:${stepName}`)}`;
}

// Builds a deterministic workflow tool call id.
function deterministicToolCallId(profileBuildRunId: string, toolName: string): string {
  return `workflow_tool_${hashId(`${profileBuildRunId}:${toolName}`)}`;
}

// Builds a compact deterministic id suffix.
function hashId(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 32);
}

// Generates repository-owned ids with stable semantic prefixes.
function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Returns the first row or fails loudly for impossible empty RETURNING results.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}

// Maps a PostgreSQL profile build run row into the public DTO.
function mapProfileBuildRunRow(row: ProfileBuildRunRow): ProfileBuildRun {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentIds: parseStringArray(row.sourceDocumentIds),
    targetRoleIds: parseStringArray(row.targetRoleIds),
    contextRoleIds: parseStringArray(row.contextRoleIds),
    otherRoleIds: parseStringArray(row.otherRoleIds),
    status: row.status,
    policyVersion: row.policyVersion,
    promptVersion: row.promptVersion,
    resultSummary: parseRecord(row.resultSummary),
    warnings: parseStringArray(row.warnings),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };

  return profileBuildRunSchema.parse(row.modelRef === null ? dto : { ...dto, modelRef: row.modelRef });
}

// Maps a PostgreSQL profile build step row into the public DTO.
function mapProfileBuildStepRow(row: ProfileBuildStepRow): ProfileBuildStep {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    profileBuildRunId: row.profileBuildRunId,
    stepName: row.stepName,
    status: row.status,
    inputRef: parseRecord(row.inputRef),
    outputSummary: parseRecord(row.outputSummary),
    createdAt: row.createdAt.toISOString()
  };

  return profileBuildStepSchema.parse({
    ...dto,
    ...(row.errorSummary === null ? {} : { errorSummary: parseRecord(row.errorSummary) }),
    ...(row.startedAt === null ? {} : { startedAt: row.startedAt.toISOString() }),
    ...(row.finishedAt === null ? {} : { finishedAt: row.finishedAt.toISOString() })
  });
}

// Maps a PostgreSQL workflow tool call row into the public DTO.
function mapWorkflowToolCallRow(row: WorkflowToolCallRow): WorkflowToolCall {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    toolName: row.toolName,
    toolKind: row.toolKind,
    inputSummary: parseRecord(row.inputSummary),
    outputSummary: parseRecord(row.outputSummary),
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString()
  };

  return workflowToolCallSchema.parse(
    row.profileBuildRunId === null ? dto : { ...dto, profileBuildRunId: row.profileBuildRunId }
  );
}

// Maps a PostgreSQL provider trace row into the public DTO.
function mapProviderTraceRow(row: ProviderTraceRow): ProviderTrace {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    providerSurfaceId: row.providerSurfaceId,
    promptTemplateId: row.promptTemplateId,
    jsonSchemaId: row.jsonSchemaId,
    policyVersion: row.policyVersion,
    requestHash: row.requestHash,
    redactedRequest: parseRecord(row.redactedRequest),
    parseStatus: row.parseStatus,
    createdAt: row.createdAt.toISOString()
  };

  return providerTraceSchema.parse({
    ...dto,
    ...(row.profileBuildRunId === null ? {} : { profileBuildRunId: row.profileBuildRunId }),
    ...(row.modelRef === null ? {} : { modelRef: row.modelRef }),
    ...(row.redactedResponse === null ? {} : { redactedResponse: parseRecord(row.redactedResponse) }),
    ...(row.rejectionReason === null ? {} : { rejectionReason: row.rejectionReason }),
    ...(row.tokenUsage === null ? {} : { tokenUsage: parseRecord(row.tokenUsage) }),
    ...(row.latencyMs === null ? {} : { latencyMs: row.latencyMs })
  });
}

// Maps a PostgreSQL persona commit row into the public DTO.
function mapPersonaVersionCommitRow(row: PersonaVersionCommitRow): PersonaVersionCommit {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    commitNumber: row.commitNumber,
    ...(row.parentCommitId === null ? {} : { parentCommitId: row.parentCommitId }),
    trigger: row.trigger,
    sourceManifestHash: row.sourceManifestHash,
    profileDocumentHash: row.profileDocumentHash,
    createdAt: row.createdAt.toISOString()
  };
}

// Maps a PostgreSQL persona document row into the public DTO.
function mapPersonaDocumentRow(row: PersonaDocumentRow): PersonaDocument {
  return {
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    personaCommitId: row.personaCommitId,
    roleProfile: parseRecord(row.roleProfile) as PersonaDocument["roleProfile"],
    dialogueStyleProfile: parseRecord(row.dialogueStyleProfile) as PersonaDocument["dialogueStyleProfile"],
    decisionActionProfile: parseRecord(row.decisionActionProfile) as PersonaDocument["decisionActionProfile"],
    relationshipMemories: parseArray(row.relationshipMemories) as PersonaDocument["relationshipMemories"],
    topicMemories: parseArray(row.topicMemories) as PersonaDocument["topicMemories"]
  };
}

// Maps a PostgreSQL persona head row into the public DTO.
function mapPersonaHeadRow(row: PersonaHeadRow): PersonaHead {
  return {
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    ...(row.activeCommitId === null ? {} : { activeCommitId: row.activeCommitId }),
    updatedAt: row.updatedAt.toISOString()
  };
}

// Maps a PostgreSQL head movement audit row into the public DTO.
function mapHeadMovementAuditRow(row: HeadMovementAuditRow): HeadMovementAudit {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    ...(row.fromCommitId === null ? {} : { fromCommitId: row.fromCommitId }),
    toCommitId: row.toCommitId,
    reason: row.reason,
    requestedBy: row.requestedBy,
    createdAt: row.createdAt.toISOString()
  };
}

// Parses JSONB arrays from pg into string arrays.
function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

// Parses JSONB arrays from pg into unknown arrays.
function parseArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

// Parses JSONB objects from pg into records.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
