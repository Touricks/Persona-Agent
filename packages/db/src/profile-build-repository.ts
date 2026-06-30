// Repository for Profile Build run creation, queue outbox intent, and worker skeleton state.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  profileBuildRunSchema,
  profileBuildStepSchema,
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
  type ProfileBuildRun,
  type ProfileBuildStep,
  type ProviderTrace,
  type ProviderTraceParseStatus,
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

export type ProfileBuildRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "SOURCE_DOCUMENT_NOT_READY"
  | "SPEAKER_BINDING_INCOMPLETE"
  | "ROLE_CLASS_MISMATCH"
  | "PROFILE_BUILD_RUN_NOT_FOUND"
  | "PROFILE_BUILD_RUN_NOT_READY"
  | "DOCUMENT_SCOPE_MISMATCH"
  | "PERSONA_COMMIT_NOT_FOUND";

export interface StartProfileBuildInput extends StartProfileBuildRequest {
  workspaceId: string;
  profileBuildRunId?: string;
}

export interface MarkProfileBuildStartedInput {
  workspaceId: string;
  profileBuildRunId: string;
}

export interface MarkProfileBuildStartedResult {
  run: ProfileBuildRun;
  steps: ProfileBuildStep[];
  workflowToolCalls: WorkflowToolCall[];
}

export interface ProfileExtractionCanonicalMessage {
  id: string;
  sourceDocumentId: string;
  sourceMessageId: string;
  orderIndex: number;
  sourceSpeakerLabel: string;
  text: string;
}

export interface ProfileExtractionSpeakerBinding {
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  workspaceRoleId: string | null;
  workspaceRoleDisplayName: string | null;
  profileClass: "target" | "context" | "other" | null;
  action: string;
}

export interface ProfileExtractionTargetRole {
  id: string;
  displayName: string;
  profileClass: "target";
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
      throw error;
    } finally {
      client.release();
    }
  }

  // Marks a queued build run running and writes idempotent skeleton trace rows.
  async markProfileBuildStarted(input: MarkProfileBuildStartedInput): Promise<MarkProfileBuildStartedResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await markRunRunning(client, input);
      await upsertStartedStep(client, run);
      const workflowToolCalls = await upsertWorkflowToolCallSkeleton(client, run);
      const steps = await listProfileBuildSteps(client, run.id);
      await client.query("COMMIT");

      return { run, steps, workflowToolCalls };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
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

  // Saves a merged PersonaDocument version and moves the active head transactionally.
  async savePersonaVersion(input: SavePersonaVersionRequest): Promise<SavePersonaVersionResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await getProfileBuildRun(client, { workspaceId: input.workspaceId, profileBuildRunId: input.profileBuildRunId });
      await assertRoleClass(client, input.workspaceId, [input.targetRoleId], "target");
      assertPersonaDocumentScope(input);
      const documentHash = buildPersonaDocumentHash(input.personaDocument);
      const existing = await findExistingVersionByHash(client, input.workspaceId, input.targetRoleId, documentHash);
      if (existing !== undefined) {
        const updatedRun = await updateProfileBuildRunFinalStatus(client, run, "completed_no_delta", {
          targetRoleId: input.targetRoleId,
          documentHash,
          reason: "duplicate_document_hash"
        });
        await upsertVersionSaveTrace(client, updatedRun, "skipped", {
          targetRoleId: input.targetRoleId,
          documentHash,
          reason: "duplicate_document_hash"
        });
        await client.query("COMMIT");

        return savePersonaVersionResultSchema.parse({
          status: "completed_no_delta",
          run: updatedRun,
          commit: existing.commit,
          document: existing.document,
          ...(existing.head === undefined ? {} : { head: existing.head }),
          documentHash
        });
      }

      const parentHead = await getPersonaHead(client, input.workspaceId, input.targetRoleId);
      const commit = await insertPersonaVersionCommit(client, input, documentHash, parentHead?.activeCommitId);
      const document = await insertPersonaDocument(client, input, documentHash);
      await insertPersonaProfileBlocks(client, input.personaDocument, documentHash);
      const head = await upsertPersonaHead(client, input.workspaceId, input.targetRoleId, input.personaDocument.personaCommitId);
      const auditId = await insertHeadMovementAudit(client, input, parentHead?.activeCommitId);
      const updatedRun = await updateProfileBuildRunFinalStatus(client, run, "completed", {
        targetRoleId: input.targetRoleId,
        commitId: commit.id,
        documentHash
      });
      await upsertVersionSaveTrace(client, updatedRun, "succeeded", {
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
}

// Validates source, binding, and role-class readiness before queue intent is written.
async function validateProfileBuildReadiness(client: PoolClient, input: StartProfileBuildInput): Promise<void> {
  await assertWorkspaceExists(client, input.workspaceId);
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

// Marks the run running while preserving idempotency for duplicate delivery.
async function markRunRunning(client: PoolClient, input: MarkProfileBuildStartedInput): Promise<ProfileBuildRun> {
  const result = await client.query<ProfileBuildRunRow>(
    `UPDATE profile_build_runs
        SET status = CASE WHEN status = 'queued' THEN 'running' ELSE status END,
            updated_at = now()
      WHERE workspace_id = $1 AND id = $2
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
    [input.workspaceId, input.profileBuildRunId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new ProfileBuildRepositoryError("PROFILE_BUILD_RUN_NOT_FOUND", `Profile build run '${input.profileBuildRunId}' was not found.`);
  }

  return mapProfileBuildRunRow(row);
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
       text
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

// Builds a deterministic document hash that excludes volatile commit ids and timestamps.
function buildPersonaDocumentHash(document: PersonaDocument): string {
  return createHash("sha256")
    .update(
      stableStringify({
        workspaceId: document.workspaceId,
        targetRoleId: document.targetRoleId,
        roleProfile: document.roleProfile,
        dialogueStyleProfile: document.dialogueStyleProfile,
        decisionActionProfile: document.decisionActionProfile,
        relationshipMemories: document.relationshipMemories,
        topicMemories: document.topicMemories
      })
    )
    .digest("hex");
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

// Inserts rebuildable string profile blocks from the saved PersonaDocument.
async function insertPersonaProfileBlocks(client: PoolClient, document: PersonaDocument, documentHash: string): Promise<void> {
  const blocks: Array<{ section: string; content: string; counterpartRoleId?: string; topicKey?: string }> = [
    { section: "role_profile", content: formatProfileBlock(document, "role_profile", document.roleProfile) },
    { section: "dialogue_style", content: formatProfileBlock(document, "dialogue_style", document.dialogueStyleProfile) },
    { section: "decision_action", content: formatProfileBlock(document, "decision_action", document.decisionActionProfile) },
    ...document.relationshipMemories.map((memory) => ({
      section: "relationship_memory",
      counterpartRoleId: memory.counterpartRoleId,
      content: formatProfileBlock(document, "relationship_memory", memory)
    })),
    ...document.topicMemories.map((memory) => ({
      section: "topic_memory",
      topicKey: memory.topicKey,
      content: formatProfileBlock(document, "topic_memory", memory)
    }))
  ];

  for (const block of blocks) {
    await client.query(
      `INSERT INTO persona_profile_blocks
         (id, workspace_id, target_role_id, persona_commit_id, section, counterpart_role_id, topic_key, content, content_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        prefixedId("profile_block"),
        document.workspaceId,
        document.targetRoleId,
        document.personaCommitId,
        block.section,
        block.counterpartRoleId ?? null,
        block.topicKey ?? null,
        block.content,
        createHash("sha256").update(`${documentHash}:${block.section}:${block.content}`).digest("hex")
      ]
    );
  }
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
        SET text = '[discarded after successful merge]',
            retention_expires_at = now()
      WHERE workspace_id = $1 AND source_document_id = ANY($2::text[])`,
    [workspaceId, sourceDocumentIds]
  );

  return result.rowCount ?? 0;
}

// Updates the profile build run final status and summary.
async function updateProfileBuildRunFinalStatus(
  client: PoolClient,
  run: ProfileBuildRun,
  status: "completed" | "completed_no_delta",
  resultSummary: Record<string, unknown>
): Promise<ProfileBuildRun> {
  const result = await client.query<ProfileBuildRunRow>(
    `UPDATE profile_build_runs
        SET status = $1,
            result_summary = $2::jsonb,
            updated_at = now()
      WHERE workspace_id = $3 AND id = $4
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

  return mapProfileBuildRunRow(requiredFirstRow(result.rows, "profile build run final status update"));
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

// Formats a section as a string ProfileBlock for later profile read tools.
function formatProfileBlock(document: PersonaDocument, section: string, content: unknown): string {
  return [
    "[ProfileBlock]",
    `workspace: ${document.workspaceId}`,
    `role: ${document.targetRoleId}`,
    `commit: ${document.personaCommitId}`,
    `section: ${section}`,
    "content:",
    stableStringify(content),
    "[/ProfileBlock]"
  ].join("\n");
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

// Inserts idempotent skeleton workflow tool calls for later workflow phases.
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
    { toolName: "merge_profile_patch", toolKind: "merge", status: "queued", outputSummary: {} },
    { toolName: "save_persona_version", toolKind: "version_save", status: "queued", outputSummary: {} },
    { toolName: "write_trace", toolKind: "trace", status: "queued", outputSummary: {} }
  ];
  const rows: WorkflowToolCall[] = [];

  for (const tool of skeleton) {
    rows.push(await upsertWorkflowToolCall(client, run, tool));
  }

  return rows;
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

// Verifies selected source documents exist and are parsed enough for build input.
async function assertSourceDocumentsReady(client: PoolClient, workspaceId: string, sourceDocumentIds: string[]): Promise<void> {
  const result = await client.query<{ id: string; parseStatus: string }>(
    `SELECT id, parse_status AS "parseStatus"
       FROM source_documents
      WHERE workspace_id = $1 AND id = ANY($2::text[])`,
    [workspaceId, sourceDocumentIds]
  );
  const byId = new Map(result.rows.map((row) => [row.id, row.parseStatus]));

  for (const sourceDocumentId of sourceDocumentIds) {
    const parseStatus = byId.get(sourceDocumentId);
    if (parseStatus !== "parsed" && parseStatus !== "warning") {
      throw new ProfileBuildRepositoryError("SOURCE_DOCUMENT_NOT_READY", `Source document '${sourceDocumentId}' is not ready.`);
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

// Stringifies JSON values with sorted object keys for stable hashing.
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (typeof value === "object" && value !== null) {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}
