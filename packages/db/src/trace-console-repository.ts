// Read-only repository for Trace Console audit views over persisted product trace rows.
import type { Pool } from "pg";
import {
  headMovementAuditSchema,
  personaChatMessageSchema,
  personaChatSessionSchema,
  personaChatToolCallSchema,
  personaChatTraceSchema,
  personaVersionCommitSchema,
  profileBuildCandidateDetailResponseSchema,
  profileBuildRunSchema,
  profileBuildStepSchema,
  providerTraceSchema,
  traceConsoleChatDetailResponseSchema,
  traceConsoleOverviewResponseSchema,
  traceConsoleProfileBuildDetailResponseSchema,
  traceIssueSchema,
  workflowToolCallSchema,
  type HeadMovementAudit,
  type PersonaChatMessage,
  type PersonaChatSession,
  type PersonaChatToolCall,
  type PersonaChatTrace,
  type PersonaVersionCommit,
  type ProfileBuildCandidateDetailResponse,
  type ProfileBuildRun,
  type ProfileBuildStep,
  type ProfileCandidateEvidenceView,
  type ProfileCandidateObservationView,
  type ProfileCandidateRejectionReason,
  type ProfileDomainCandidateSummary,
  type ProfileSection,
  type ProviderTrace,
  type TraceConsoleChatDetailResponse,
  type TraceConsoleOverviewResponse,
  type TraceConsoleProfileBuildDetailResponse,
  type TraceIssue,
  type WorkflowToolCall
} from "@persona-memory/contracts";

export type TraceConsoleRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "PROFILE_BUILD_RUN_NOT_FOUND"
  | "CHAT_SESSION_NOT_FOUND"
  | "CHAT_MESSAGE_NOT_FOUND";

export interface TraceConsoleWorkspaceInput {
  workspaceId: string;
  limit?: number;
}

export interface TraceConsoleProfileBuildInput {
  workspaceId: string;
  profileBuildRunId: string;
}

export interface TraceConsoleChatInput {
  workspaceId: string;
  sessionId: string;
  userMessageId?: string;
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
  toolKind: WorkflowToolCall["toolKind"];
  inputSummary: unknown;
  outputSummary: unknown;
  status: WorkflowToolCall["status"];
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
  parseStatus: ProviderTrace["parseStatus"];
  rejectionReason: string | null;
  tokenUsage: unknown | null;
  latencyMs: number | null;
  createdAt: Date;
}

interface CandidateEvidenceRefRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  canonicalMessageId: string | null;
  sourceMessageId: string;
  speakerRoleId: string | null;
  quote: string;
  sourceSpan: unknown;
  quoteMatchStatus: "exact" | "normalized" | "failed";
  createdAt: Date;
}

interface CandidateObservationRow {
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
  trigger: PersonaVersionCommit["trigger"];
  sourceManifestHash: string;
  profileDocumentHash: string;
  createdAt: Date;
}

interface HeadMovementAuditRow {
  id: string;
  workspaceId: string;
  targetRoleId: string;
  fromCommitId: string | null;
  toCommitId: string;
  reason: HeadMovementAudit["reason"];
  requestedBy: HeadMovementAudit["requestedBy"];
  createdAt: Date;
}

interface ChatSessionRow {
  id: string;
  workspaceId: string;
  personaAgentId: string;
  targetRoleId: string;
  defaultCommitId: string | null;
  status: PersonaChatSession["status"];
  title: string | null;
  summary: string | null;
  interlocutorMode: "self" | "roleplay";
  counterpartRoleId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ChatMessageRow {
  id: string;
  sessionId: string;
  sender: PersonaChatMessage["sender"];
  text: string;
  replyStatus: PersonaChatMessage["replyStatus"] | null;
  createdAt: Date;
}

interface ChatToolCallRow {
  id: string;
  workspaceId: string;
  sessionId: string;
  userMessageId: string | null;
  toolName: string;
  toolKind: PersonaChatToolCall["toolKind"];
  inputSummary: unknown;
  outputSummary: unknown;
  status: PersonaChatToolCall["status"];
  createdAt: Date;
}

interface ChatTraceRow {
  id: string;
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  targetRoleIds: unknown;
  usedPersonaCommitIds: unknown;
  usedProfileBlockIds: unknown;
  toolCallTraceIds: unknown;
  replyStatus: PersonaChatTrace["replyStatus"];
  strategy: PersonaChatTrace["strategy"] | null;
  fallbackReason: string | null;
  rounds: number | null;
  stopReason: PersonaChatTrace["stopReason"] | null;
  createdAt: Date;
}

interface TraceIssueRow {
  id: string;
  workspaceId: string;
  traceScope: TraceIssue["traceScope"];
  scopeId: string;
  severity: TraceIssue["severity"];
  issueCode: string;
  message: string;
  createdAt: Date;
}

export class TraceConsoleRepositoryError extends Error {
  readonly code: TraceConsoleRepositoryErrorCode;

  // Creates a typed Trace Console repository error for API mapping.
  constructor(code: TraceConsoleRepositoryErrorCode, message: string) {
    super(message);
    this.name = "TraceConsoleRepositoryError";
    this.code = code;
  }
}

export class TraceConsoleRepository {
  private readonly pool: Pool;

  // Creates a read-only Trace Console repository over a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Reads workspace-level trace summaries from persisted product tables.
  async getWorkspaceTraceOverview(input: TraceConsoleWorkspaceInput): Promise<TraceConsoleOverviewResponse> {
    await this.assertWorkspaceExists(input.workspaceId);
    const limit = normalizeLimit(input.limit);
    const [imports, profileBuilds, chatSessions, queueOutbox, workerRuns, issues] = await Promise.all([
      this.listImportSummaries(input.workspaceId, limit),
      this.listProfileBuildSummaries(input.workspaceId, limit),
      this.listChatSessionSummaries(input.workspaceId, limit),
      this.listQueueOutboxSummaries(input.workspaceId, limit),
      this.listWorkerRunSummaries(input.workspaceId, limit),
      this.listTraceIssues(input.workspaceId, limit)
    ]);

    return traceConsoleOverviewResponseSchema.parse({
      workspaceId: input.workspaceId,
      imports,
      profileBuilds,
      chatSessions,
      queueOutbox,
      workerRuns,
      issues
    });
  }

  // Reads one profile-build trace detail by run id.
  async getProfileBuildTrace(input: TraceConsoleProfileBuildInput): Promise<TraceConsoleProfileBuildDetailResponse> {
    const run = await this.getProfileBuildRun(input);
    const [steps, workflowToolCalls, providerTraces, candidateDetail, versionCommits, headMovements, issues] = await Promise.all([
      this.listProfileBuildSteps(input.workspaceId, input.profileBuildRunId),
      this.listWorkflowToolCalls(input.workspaceId, input.profileBuildRunId),
      this.listProviderTraces(input.workspaceId, input.profileBuildRunId),
      this.getProfileBuildCandidateDetail(input.workspaceId, input.profileBuildRunId),
      this.listVersionCommits(input.workspaceId, input.profileBuildRunId, run.targetRoleIds),
      this.listHeadMovements(input.workspaceId, input.profileBuildRunId, run.targetRoleIds),
      this.listTraceIssuesForScopes(input.workspaceId, ["profile_build", "merge", "version"], [
        input.profileBuildRunId,
        ...run.targetRoleIds
      ])
    ]);
    const retentionResult = extractRetentionResult(run, steps);

    return traceConsoleProfileBuildDetailResponseSchema.parse({
      run,
      steps,
      workflowToolCalls,
      providerTraces,
      candidateDetail,
      mergeSummary: extractMergeSummary(steps),
      versionCommits,
      headMovements,
      ...(retentionResult === undefined ? {} : { retentionResult }),
      issues
    });
  }

  // Reads one Persona Chat trace detail by session and optional user message id.
  async getPersonaChatTrace(input: TraceConsoleChatInput): Promise<TraceConsoleChatDetailResponse> {
    const session = await this.getChatSession(input.workspaceId, input.sessionId);
    if (input.userMessageId !== undefined) {
      await this.assertChatMessageExists(input.workspaceId, input.sessionId, input.userMessageId);
    }
    const [messages, toolCalls, traces, issues] = await Promise.all([
      this.listChatMessages(input),
      this.listChatToolCalls(input),
      this.listChatTraces(input),
      this.listTraceIssuesForScopes(input.workspaceId, ["chat"], [input.sessionId, ...(input.userMessageId === undefined ? [] : [input.userMessageId])])
    ]);

    return traceConsoleChatDetailResponseSchema.parse({
      session,
      messages,
      toolCalls,
      traces,
      replyStatusAudit: buildReplyStatusAudit(messages, toolCalls),
      issues
    });
  }

  // Verifies the workspace exists before read-model queries.
  private async assertWorkspaceExists(workspaceId: string): Promise<void> {
    const result = await this.pool.query<{ id: string }>("SELECT id FROM workspaces WHERE id = $1", [workspaceId]);
    if (result.rows[0] === undefined) {
      throw new TraceConsoleRepositoryError("WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
    }
  }

  // Lists source import summaries for Trace Console overview.
  private async listImportSummaries(workspaceId: string, limit: number): Promise<TraceConsoleOverviewResponse["imports"]> {
    const result = await this.pool.query(
      `SELECT
         sd.id AS "sourceDocumentId",
         sd.source_kind AS "sourceKind",
         sd.parse_status AS "parseStatus",
         sd.lifecycle_status AS "lifecycleStatus",
         count(DISTINCT ss.id)::int AS "speakerCount",
         count(DISTINCT ccm.id)::int AS "canonicalMessageCount",
         iqr.report->>'status' AS "importQualityStatus",
         sd.created_at AS "createdAt"
       FROM source_documents sd
       LEFT JOIN source_speakers ss ON ss.source_document_id = sd.id
       LEFT JOIN canonical_conversation_messages ccm ON ccm.source_document_id = sd.id
       LEFT JOIN import_quality_reports iqr ON iqr.source_document_id = sd.id
       WHERE sd.workspace_id = $1
       GROUP BY sd.id, iqr.report
       ORDER BY sd.created_at DESC
       LIMIT $2`,
      [workspaceId, limit]
    );

    return result.rows.map((row) => ({
      ...row,
      createdAt: asDate(row.createdAt).toISOString()
    }));
  }

  // Lists profile build summaries for Trace Console overview.
  private async listProfileBuildSummaries(workspaceId: string, limit: number): Promise<TraceConsoleOverviewResponse["profileBuilds"]> {
    const result = await this.pool.query(
      `SELECT
         pbr.id AS "profileBuildRunId",
         pbr.status,
         pbr.source_document_ids AS "sourceDocumentIds",
         pbr.target_role_ids AS "targetRoleIds",
         count(DISTINCT pbs.id)::int AS "stepCount",
         count(DISTINCT wtc.id)::int AS "workflowToolCallCount",
         count(DISTINCT pt.id)::int AS "providerTraceCount",
         pbr.created_at AS "createdAt",
         pbr.updated_at AS "updatedAt"
       FROM profile_build_runs pbr
       LEFT JOIN profile_build_steps pbs ON pbs.profile_build_run_id = pbr.id
       LEFT JOIN workflow_tool_calls wtc ON wtc.profile_build_run_id = pbr.id
       LEFT JOIN provider_traces pt ON pt.profile_build_run_id = pbr.id
       WHERE pbr.workspace_id = $1
       GROUP BY pbr.id
       ORDER BY pbr.created_at DESC
       LIMIT $2`,
      [workspaceId, limit]
    );

    return result.rows.map((row) => ({
      profileBuildRunId: String(row.profileBuildRunId),
      status: row.status,
      sourceDocumentIds: parseStringArray(row.sourceDocumentIds),
      targetRoleIds: parseStringArray(row.targetRoleIds),
      stepCount: Number(row.stepCount),
      workflowToolCallCount: Number(row.workflowToolCallCount),
      providerTraceCount: Number(row.providerTraceCount),
      createdAt: asDate(row.createdAt).toISOString(),
      updatedAt: asDate(row.updatedAt).toISOString()
    }));
  }

  // Lists Persona Chat session summaries for Trace Console overview.
  private async listChatSessionSummaries(workspaceId: string, limit: number): Promise<TraceConsoleOverviewResponse["chatSessions"]> {
    const result = await this.pool.query(
      `SELECT
         pcs.id AS "sessionId",
         pcs.status,
         pcs.target_role_id AS "targetRoleId",
         count(DISTINCT pcm.id)::int AS "messageCount",
         count(DISTINCT pctc.id)::int AS "toolCallCount",
         count(DISTINCT pct.id)::int AS "traceCount",
         pcs.updated_at AS "updatedAt"
       FROM persona_chat_sessions pcs
       LEFT JOIN persona_chat_messages pcm ON pcm.session_id = pcs.id
       LEFT JOIN persona_chat_tool_calls pctc ON pctc.session_id = pcs.id
       LEFT JOIN persona_chat_traces pct ON pct.session_id = pcs.id
       WHERE pcs.workspace_id = $1
       GROUP BY pcs.id
       ORDER BY pcs.updated_at DESC
       LIMIT $2`,
      [workspaceId, limit]
    );

    return result.rows.map((row) => ({
      sessionId: String(row.sessionId),
      status: row.status,
      targetRoleId: String(row.targetRoleId),
      messageCount: Number(row.messageCount),
      toolCallCount: Number(row.toolCallCount),
      traceCount: Number(row.traceCount),
      updatedAt: asDate(row.updatedAt).toISOString()
    }));
  }

  // Lists queue outbox summaries for Trace Console overview.
  private async listQueueOutboxSummaries(workspaceId: string, limit: number): Promise<TraceConsoleOverviewResponse["queueOutbox"]> {
    const result = await this.pool.query(
      `SELECT
         id AS "outboxId",
         queue_name AS "queueName",
         job_name AS "jobName",
         status,
         attempt_count AS "attemptCount",
         created_at AS "createdAt"
       FROM queue_outbox
       WHERE workspace_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [workspaceId, limit]
    );

    return result.rows.map((row) => ({
      ...row,
      createdAt: asDate(row.createdAt).toISOString()
    }));
  }

  // Lists worker run summaries for Trace Console overview.
  private async listWorkerRunSummaries(workspaceId: string, limit: number): Promise<TraceConsoleOverviewResponse["workerRuns"]> {
    const result = await this.pool.query(
      `SELECT
         id AS "workerRunId",
         queue_name AS "queueName",
         job_id AS "jobId",
         worker_name AS "workerName",
         status,
         attempt_number AS "attemptNumber",
         started_at AS "startedAt",
         finished_at AS "finishedAt"
       FROM worker_runs
       WHERE workspace_id = $1
       ORDER BY started_at DESC
       LIMIT $2`,
      [workspaceId, limit]
    );

    return result.rows.map((row) => ({
      workerRunId: String(row.workerRunId),
      queueName: String(row.queueName),
      jobId: String(row.jobId),
      workerName: String(row.workerName),
      status: mapWorkerRunStatus(row.status),
      attemptNumber: Number(row.attemptNumber),
      startedAt: asDate(row.startedAt).toISOString(),
      ...(row.finishedAt === null ? {} : { finishedAt: asDate(row.finishedAt).toISOString() })
    }));
  }

  // Lists recent trace issues for Trace Console overview.
  private async listTraceIssues(workspaceId: string, limit: number): Promise<TraceIssue[]> {
    const result = await this.pool.query<TraceIssueRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         trace_scope AS "traceScope",
         scope_id AS "scopeId",
         severity,
         issue_code AS "issueCode",
         message,
         created_at AS "createdAt"
       FROM trace_issues
       WHERE workspace_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [workspaceId, limit]
    );

    return result.rows.map(mapTraceIssueRow);
  }

  // Reads one profile build run or throws a typed not-found error.
  private async getProfileBuildRun(input: TraceConsoleProfileBuildInput): Promise<ProfileBuildRun> {
    const result = await this.pool.query<ProfileBuildRunRow>(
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
      throw new TraceConsoleRepositoryError("PROFILE_BUILD_RUN_NOT_FOUND", `Profile build run '${input.profileBuildRunId}' was not found.`);
    }

    return mapProfileBuildRunRow(row);
  }

  // Lists profile build steps for one run.
  private async listProfileBuildSteps(workspaceId: string, profileBuildRunId: string): Promise<ProfileBuildStep[]> {
    const result = await this.pool.query<ProfileBuildStepRow>(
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
       WHERE workspace_id = $1 AND profile_build_run_id = $2
       ORDER BY created_at ASC`,
      [workspaceId, profileBuildRunId]
    );

    return result.rows.map(mapProfileBuildStepRow);
  }

  // Lists workflow tool calls for one run.
  private async listWorkflowToolCalls(workspaceId: string, profileBuildRunId: string): Promise<WorkflowToolCall[]> {
    const result = await this.pool.query<WorkflowToolCallRow>(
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
       WHERE workspace_id = $1 AND profile_build_run_id = $2
       ORDER BY created_at ASC`,
      [workspaceId, profileBuildRunId]
    );

    return result.rows.map(mapWorkflowToolCallRow);
  }

  // Lists provider traces for one run.
  private async listProviderTraces(workspaceId: string, profileBuildRunId: string): Promise<ProviderTrace[]> {
    const result = await this.pool.query<ProviderTraceRow>(
      `SELECT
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
         created_at AS "createdAt"
       FROM provider_traces
       WHERE workspace_id = $1 AND profile_build_run_id = $2
       ORDER BY created_at ASC`,
      [workspaceId, profileBuildRunId]
    );

    return result.rows.map(mapProviderTraceRow);
  }

  // Reads durable candidate observation and verification rows for one run.
  private async getProfileBuildCandidateDetail(workspaceId: string, profileBuildRunId: string): Promise<ProfileBuildCandidateDetailResponse> {
    const observationResult = await this.pool.query<CandidateObservationRow>(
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
    const evidenceById = evidenceRefIds.length === 0 ? new Map<string, ProfileCandidateEvidenceView>() : await this.listCandidateEvidenceRefs(workspaceId, evidenceRefIds);
    const observations = observationResult.rows.map((row) => mapCandidateObservationRow(row, evidenceById));

    return profileBuildCandidateDetailResponseSchema.parse({
      workspaceId,
      profileBuildRunId,
      summaries: buildCandidateSummaries(observations),
      candidatesByTargetRole: buildCandidateGroups(observations)
    });
  }

  // Reads evidence refs used by durable candidate observations.
  private async listCandidateEvidenceRefs(workspaceId: string, evidenceRefIds: string[]): Promise<Map<string, ProfileCandidateEvidenceView>> {
    const result = await this.pool.query<CandidateEvidenceRefRow>(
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
        const view = mapCandidateEvidenceRefRow(row, sourceSpan.evidenceRole === "counter" ? "counter" : "support");

        return [view.evidenceRefId, view];
      })
    );
  }

  // Lists version commits for target roles in one profile build run.
  private async listVersionCommits(workspaceId: string, profileBuildRunId: string, targetRoleIds: string[]): Promise<PersonaVersionCommit[]> {
    if (targetRoleIds.length === 0) {
      return [];
    }
    const result = await this.pool.query<PersonaVersionCommitRow>(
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
       WHERE workspace_id = $1
         AND target_role_id = ANY($2::text[])
         AND profile_change_summary->>'profileBuildRunId' = $3
       ORDER BY created_at DESC`,
      [workspaceId, targetRoleIds, profileBuildRunId]
    );

    return result.rows.map(mapPersonaVersionCommitRow);
  }

  // Lists head movement audits for target roles in one profile build run.
  private async listHeadMovements(workspaceId: string, profileBuildRunId: string, targetRoleIds: string[]): Promise<HeadMovementAudit[]> {
    if (targetRoleIds.length === 0) {
      return [];
    }
    const result = await this.pool.query<HeadMovementAuditRow>(
      `SELECT
         phma.id,
         phma.workspace_id AS "workspaceId",
         phma.target_role_id AS "targetRoleId",
         phma.from_commit_id AS "fromCommitId",
         phma.to_commit_id AS "toCommitId",
         phma.reason,
         phma.requested_by AS "requestedBy",
         phma.created_at AS "createdAt"
       FROM persona_head_move_audits phma
       JOIN persona_version_commits pvc
         ON pvc.workspace_id = phma.workspace_id
        AND pvc.target_role_id = phma.target_role_id
        AND pvc.id = phma.to_commit_id
       WHERE phma.workspace_id = $1
         AND phma.target_role_id = ANY($2::text[])
         AND pvc.profile_change_summary->>'profileBuildRunId' = $3
       ORDER BY phma.created_at DESC`,
      [workspaceId, targetRoleIds, profileBuildRunId]
    );

    return result.rows.map(mapHeadMovementAuditRow);
  }

  // Lists trace issues filtered by scope and scope id.
  private async listTraceIssuesForScopes(workspaceId: string, traceScopes: TraceIssue["traceScope"][], scopeIds: string[]): Promise<TraceIssue[]> {
    const result = await this.pool.query<TraceIssueRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         trace_scope AS "traceScope",
         scope_id AS "scopeId",
         severity,
         issue_code AS "issueCode",
         message,
         created_at AS "createdAt"
       FROM trace_issues
       WHERE workspace_id = $1 AND trace_scope = ANY($2::text[]) AND scope_id = ANY($3::text[])
       ORDER BY created_at DESC`,
      [workspaceId, traceScopes, scopeIds]
    );

    return result.rows.map(mapTraceIssueRow);
  }

  // Reads one chat session or throws a typed not-found error.
  private async getChatSession(workspaceId: string, sessionId: string): Promise<PersonaChatSession> {
    const result = await this.pool.query<ChatSessionRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         persona_agent_id AS "personaAgentId",
         target_role_id AS "targetRoleId",
         default_commit_id AS "defaultCommitId",
         status,
         title,
         summary,
         interlocutor_mode AS "interlocutorMode",
         counterpart_role_id AS "counterpartRoleId",
         created_at AS "createdAt",
         updated_at AS "updatedAt"
       FROM persona_chat_sessions
       WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, sessionId]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new TraceConsoleRepositoryError("CHAT_SESSION_NOT_FOUND", `Persona Chat session '${sessionId}' was not found.`);
    }

    return mapChatSessionRow(row);
  }

  // Verifies an optional user message filter belongs to the requested session.
  private async assertChatMessageExists(workspaceId: string, sessionId: string, userMessageId: string): Promise<void> {
    const result = await this.pool.query<{ id: string }>(
      `SELECT id FROM persona_chat_messages WHERE workspace_id = $1 AND session_id = $2 AND id = $3 AND sender = 'user'`,
      [workspaceId, sessionId, userMessageId]
    );
    if (result.rows[0] === undefined) {
      throw new TraceConsoleRepositoryError("CHAT_MESSAGE_NOT_FOUND", `User message '${userMessageId}' was not found.`);
    }
  }

  // Lists chat messages for a session or the selected user-message trace pair.
  private async listChatMessages(input: TraceConsoleChatInput): Promise<PersonaChatMessage[]> {
    if (input.userMessageId !== undefined) {
      return this.listChatMessagesForUserMessage(input.workspaceId, input.sessionId, input.userMessageId);
    }
    const result = await this.pool.query<ChatMessageRow>(
      `SELECT
         id,
         session_id AS "sessionId",
         sender,
         text,
         reply_status AS "replyStatus",
         created_at AS "createdAt"
       FROM persona_chat_messages
       WHERE workspace_id = $1 AND session_id = $2
       ORDER BY created_at ASC, id ASC`,
      [input.workspaceId, input.sessionId]
    );

    return result.rows.map(mapChatMessageRow);
  }

  // Lists the selected user message and its associated persona-agent reply.
  private async listChatMessagesForUserMessage(workspaceId: string, sessionId: string, userMessageId: string): Promise<PersonaChatMessage[]> {
    const result = await this.pool.query<ChatMessageRow>(
      `WITH selected_trace AS (
         SELECT id
         FROM persona_chat_traces
         WHERE workspace_id = $1 AND session_id = $2 AND user_message_id = $3
       )
       SELECT
         pcm.id,
         pcm.session_id AS "sessionId",
         pcm.sender,
         pcm.text,
         pcm.reply_status AS "replyStatus",
         pcm.created_at AS "createdAt"
       FROM persona_chat_messages pcm
       WHERE pcm.workspace_id = $1
         AND pcm.session_id = $2
         AND (
           (pcm.id = $3 AND pcm.sender = 'user')
           OR (pcm.sender = 'persona_agent' AND pcm.trace_id IN (SELECT id FROM selected_trace))
         )
       ORDER BY pcm.created_at ASC, pcm.id ASC`,
      [workspaceId, sessionId, userMessageId]
    );

    return result.rows.map(mapChatMessageRow);
  }

  // Lists chat tool calls for a session and optional user message.
  private async listChatToolCalls(input: TraceConsoleChatInput): Promise<PersonaChatToolCall[]> {
    const result = await this.pool.query<ChatToolCallRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         session_id AS "sessionId",
         user_message_id AS "userMessageId",
         tool_name AS "toolName",
         tool_kind AS "toolKind",
         input_summary AS "inputSummary",
         output_summary AS "outputSummary",
         status,
         created_at AS "createdAt"
       FROM persona_chat_tool_calls
       WHERE workspace_id = $1 AND session_id = $2
         AND ($3::text IS NULL OR user_message_id = $3)
       ORDER BY created_at ASC`,
      [input.workspaceId, input.sessionId, input.userMessageId ?? null]
    );

    return result.rows.map(mapChatToolCallRow);
  }

  // Lists saved chat traces for a session and optional user message.
  private async listChatTraces(input: TraceConsoleChatInput): Promise<PersonaChatTrace[]> {
    const result = await this.pool.query<ChatTraceRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         session_id AS "sessionId",
         user_message_id AS "userMessageId",
         target_role_ids AS "targetRoleIds",
         used_persona_commit_ids AS "usedPersonaCommitIds",
         used_profile_block_ids AS "usedProfileBlockIds",
         tool_call_trace_ids AS "toolCallTraceIds",
         reply_status AS "replyStatus",
         strategy,
         fallback_reason AS "fallbackReason",
         rounds,
         stop_reason AS "stopReason",
         created_at AS "createdAt"
       FROM persona_chat_traces
       WHERE workspace_id = $1 AND session_id = $2
         AND ($3::text IS NULL OR user_message_id = $3)
       ORDER BY created_at ASC`,
      [input.workspaceId, input.sessionId, input.userMessageId ?? null]
    );

    return result.rows.map(mapChatTraceRow);
  }
}

// Extracts a compact merge summary from the persisted merge step.
function extractMergeSummary(steps: ProfileBuildStep[]): Record<string, unknown> {
  const mergeStep = steps.find((step) => step.stepName === "merge_profile_patch");
  if (mergeStep === undefined) {
    return {};
  }

  const nestedSummary = parseRecord(mergeStep.outputSummary.mergeSummary);
  return Object.keys(nestedSummary).length === 0 ? mergeStep.outputSummary : nestedSummary;
}

// Extracts retention cleanup output into a typed run-scoped read model when available.
function extractRetentionResult(
  run: ProfileBuildRun,
  steps: ProfileBuildStep[]
): TraceConsoleProfileBuildDetailResponse["retentionResult"] {
  const retentionStep = steps.find((step) => step.stepName === "retention_cleanup" && step.status === "succeeded");
  if (retentionStep === undefined) {
    return undefined;
  }

  return {
    workspaceId: run.workspaceId,
    profileBuildRunId: run.id,
    discardedSourceDocumentIds: parseStringArray(retentionStep.outputSummary.discardedSourceDocumentIds),
    redactedCanonicalMessageCount:
      typeof retentionStep.outputSummary.redactedCanonicalMessageCount === "number"
        ? retentionStep.outputSummary.redactedCanonicalMessageCount
        : 0
  };
}

// Maps durable worker run statuses into the Trace Console public status enum.
function mapWorkerRunStatus(status: unknown): TraceConsoleOverviewResponse["workerRuns"][number]["status"] {
  switch (status) {
    case "started":
      return "running";
    case "retryable_failed":
      return "failed_retryable";
    case "final_failed":
      return "failed_final";
    case "succeeded":
    case "cancelled":
    case "running":
    case "failed_retryable":
    case "failed_final":
      return status;
    default:
      return "failed_final";
  }
}

// Normalizes overview list limits to a bounded read-only value.
function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isInteger(limit)) {
    return 20;
  }

  return Math.min(Math.max(limit, 1), 100);
}

// Builds a reply-status audit summary for Persona Chat detail views.
function buildReplyStatusAudit(messages: PersonaChatMessage[], toolCalls: PersonaChatToolCall[]): TraceConsoleChatDetailResponse["replyStatusAudit"] {
  const statusToolCalls = toolCalls.filter((toolCall) => toolCall.toolName === "assess_persona_reply_status" && toolCall.status === "succeeded");
  const personaMessages = messages.filter((message) => message.sender === "persona_agent" && message.replyStatus !== undefined);
  const firstStatusToolCallAt = statusToolCalls.map((toolCall) => Date.parse(toolCall.createdAt)).sort((a, b) => a - b)[0];
  const statusToolCallSeenBeforePersonaMessage =
    personaMessages.length === 0
      ? statusToolCalls.length > 0
      : firstStatusToolCallAt !== undefined && personaMessages.every((message) => firstStatusToolCallAt <= Date.parse(message.createdAt));

  return {
    statusToolCallCount: statusToolCalls.length,
    personaMessageCount: personaMessages.length,
    statusToolCallSeenBeforePersonaMessage
  };
}

// Maps a profile build run row into its contract DTO.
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

// Maps a profile build step row into its contract DTO.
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

// Maps a workflow tool call row into its contract DTO.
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

// Maps a provider trace row into its contract DTO.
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

// Maps a candidate evidence ref row into a read DTO.
function mapCandidateEvidenceRefRow(row: CandidateEvidenceRefRow, evidenceRole: "support" | "counter"): ProfileCandidateEvidenceView {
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

// Maps one durable observation record into the candidate read model.
function mapCandidateObservationRow(
  row: CandidateObservationRow,
  evidenceById: Map<string, ProfileCandidateEvidenceView>
): ProfileCandidateObservationView {
  const profileBuildRunId = row.profileBuildRunId;
  if (profileBuildRunId === null) {
    throw new Error(`Observation record '${row.id}' is not attached to a profile build run.`);
  }
  const evidenceRefIds = parseStringArray(row.evidenceRefIds);

  return {
    observationRecordId: row.id,
    workspaceId: row.workspaceId,
    profileBuildRunId,
    ...(row.targetRoleId === null ? {} : { targetRoleId: row.targetRoleId }),
    section: row.section as ProfileSection,
    claim: row.claim,
    scope: parseRecord(row.scope),
    verification: {
      validationStatus: row.validationStatus === "validated" ? "accepted" : "rejected",
      ...(row.rejectionReason === null ? {} : { rejectionReason: row.rejectionReason as ProfileCandidateRejectionReason }),
      evidenceRefIds,
      evidenceRefs: evidenceRefIds.flatMap((evidenceRefId) => {
        const evidence = evidenceById.get(evidenceRefId);
        return evidence === undefined ? [] : [evidence];
      })
    },
    createdAt: row.createdAt.toISOString()
  };
}

// Builds per-target and per-domain candidate summaries.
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

// Groups candidate observations by target role and section.
function buildCandidateGroups(observations: ProfileCandidateObservationView[]): ProfileBuildCandidateDetailResponse["candidatesByTargetRole"] {
  const grouped = new Map<string, ProfileCandidateObservationView[]>();
  for (const observation of observations) {
    const targetRoleKey = observation.targetRoleId ?? "";
    grouped.set(targetRoleKey, [...(grouped.get(targetRoleKey) ?? []), observation]);
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([targetRoleId, targetObservations]) => {
      const bySection = new Map<ProfileSection, ProfileCandidateObservationView[]>();
      for (const observation of targetObservations) {
        bySection.set(observation.section, [...(bySection.get(observation.section) ?? []), observation]);
      }

      return {
        ...(targetRoleId.length === 0 ? {} : { targetRoleId }),
        sections: [...bySection.entries()]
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

// Maps a version commit row into its contract DTO.
function mapPersonaVersionCommitRow(row: PersonaVersionCommitRow): PersonaVersionCommit {
  return personaVersionCommitSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    commitNumber: row.commitNumber,
    ...(row.parentCommitId === null ? {} : { parentCommitId: row.parentCommitId }),
    trigger: row.trigger,
    sourceManifestHash: row.sourceManifestHash,
    profileDocumentHash: row.profileDocumentHash,
    createdAt: row.createdAt.toISOString()
  });
}

// Maps a head movement audit row into its contract DTO.
function mapHeadMovementAuditRow(row: HeadMovementAuditRow): HeadMovementAudit {
  return headMovementAuditSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    ...(row.fromCommitId === null ? {} : { fromCommitId: row.fromCommitId }),
    toCommitId: row.toCommitId,
    reason: row.reason,
    requestedBy: row.requestedBy,
    createdAt: row.createdAt.toISOString()
  });
}

// Maps a chat session row into its contract DTO.
function mapChatSessionRow(row: ChatSessionRow): PersonaChatSession {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    personaAgentId: row.personaAgentId,
    targetRoleId: row.targetRoleId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };

  return personaChatSessionSchema.parse({
    ...dto,
    ...(row.defaultCommitId === null ? {} : { defaultCommitId: row.defaultCommitId }),
    ...(row.title === null ? {} : { title: row.title }),
    ...(row.summary === null ? {} : { summary: row.summary }),
    interlocutorMode: row.interlocutorMode,
    ...(row.counterpartRoleId === null ? {} : { counterpartRoleId: row.counterpartRoleId })
  });
}

// Maps a chat message row into its contract DTO.
function mapChatMessageRow(row: ChatMessageRow): PersonaChatMessage {
  return personaChatMessageSchema.parse({
    id: row.id,
    sessionId: row.sessionId,
    sender: row.sender,
    text: row.text,
    ...(row.replyStatus === null ? {} : { replyStatus: row.replyStatus }),
    createdAt: row.createdAt.toISOString()
  });
}

// Maps a chat tool call row into its contract DTO.
function mapChatToolCallRow(row: ChatToolCallRow): PersonaChatToolCall {
  return personaChatToolCallSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sessionId: row.sessionId,
    ...(row.userMessageId === null ? {} : { userMessageId: row.userMessageId }),
    toolName: row.toolName,
    toolKind: row.toolKind,
    inputSummary: parseRecord(row.inputSummary),
    outputSummary: parseRecord(row.outputSummary),
    status: row.status,
    createdAt: row.createdAt.toISOString()
  });
}

// Maps a chat trace row into its contract DTO.
function mapChatTraceRow(row: ChatTraceRow): PersonaChatTrace {
  return personaChatTraceSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    sessionId: row.sessionId,
    userMessageId: row.userMessageId,
    targetRoleIds: parseStringArray(row.targetRoleIds),
    usedPersonaCommitIds: parseStringArray(row.usedPersonaCommitIds),
    usedProfileBlockIds: parseStringArray(row.usedProfileBlockIds),
    toolCallTraceIds: parseStringArray(row.toolCallTraceIds),
    replyStatus: row.replyStatus,
    ...(row.strategy === null ? {} : { strategy: row.strategy }),
    ...(row.fallbackReason === null ? {} : { fallbackReason: row.fallbackReason }),
    ...(row.rounds === null ? {} : { rounds: row.rounds }),
    ...(row.stopReason === null ? {} : { stopReason: row.stopReason }),
    createdAt: row.createdAt.toISOString()
  });
}

// Maps a trace issue row into its contract DTO.
function mapTraceIssueRow(row: TraceIssueRow): TraceIssue {
  return traceIssueSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    traceScope: row.traceScope,
    scopeId: row.scopeId,
    severity: row.severity,
    issueCode: row.issueCode,
    message: row.message,
    createdAt: row.createdAt.toISOString()
  });
}

// Converts pg values that should be Date instances into Date objects.
function asDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

// Parses JSONB arrays from pg into string arrays.
function parseStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}

// Returns unique strings while preserving insertion order.
function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

// Parses JSONB objects from pg into plain records.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
