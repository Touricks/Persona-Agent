// Repository for Profile Build run creation, queue outbox intent, and worker skeleton state.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  profileBuildRunSchema,
  profileBuildStepSchema,
  providerTraceSchema,
  startProfileBuildResponseSchema,
  workflowToolCallSchema,
  type ProfileBuildRun,
  type ProfileBuildStep,
  type ProviderTrace,
  type ProviderTraceParseStatus,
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
  | "PROFILE_BUILD_RUN_NOT_READY";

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

// Parses JSONB arrays from pg into string arrays.
function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

// Parses JSONB objects from pg into records.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
