// Profile build repository tests for queued runs, outbox intent, and worker skeleton idempotency.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { DIALOGUE_SAMPLE_LABEL, personaDocumentVersion, type PersonaDocument, type ProfileSection } from "@persona-memory/contracts";
import { ProfileBuildRepository, ProfileBuildRepositoryError } from "./profile-build-repository";
import { RoleRepository } from "./role-repository";
import { SourceImportRepository } from "./source-import-repository";
import { WorkspaceRepository } from "./workspace-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_profile_build_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const sourceRepository = new SourceImportRepository(pool);
const roleRepository = new RoleRepository(pool);
const profileBuildRepository = new ProfileBuildRepository(pool);
const workspaceRepository = new WorkspaceRepository(pool);

interface ReadyBuildScope {
  workspaceId: string;
  sourceDocumentId: string;
  targetRoleId: string;
  contextRoleId: string;
}

interface RunningBuildScope extends ReadyBuildScope {
  profileBuildRunId: string;
}

// Opens an isolated schema for profile build repository integration tests.
beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
});

// Closes the pool and removes the isolated schema.
afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Verifies start build writes queued run, initial steps, and outbox intent atomically.
async function expectStartBuildCreatesRunStepsAndOutbox(): Promise<void> {
  const scope = await createReadyBuildScope();
  const result = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1",
    modelRef: "model.v1"
  });
  const outbox = await pool.query<{ status: string; job_id: string }>("SELECT status, job_id FROM queue_outbox WHERE id = $1", [
    result.outbox.id
  ]);

  expect(result.run).toMatchObject({
    workspaceId: scope.workspaceId,
    status: "queued",
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: []
  });
  expect(result.steps.map((step) => step.stepName)).toEqual([
    "prepare_build",
    "extract_profile_patch",
    "verify_candidate_signals",
    "merge_profile_patch",
    "save_persona_version",
    "retention_cleanup",
    "write_trace"
  ]);
  expect(result.outbox).toMatchObject({ queueName: "profile-build", jobName: "start_profile_build" });
  expect(outbox.rows[0]).toMatchObject({ status: "pending", job_id: result.outbox.jobId });
}

// Verifies missing speaker bindings block build start before outbox creation.
async function expectStartBuildRejectsIncompleteBindings(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Incomplete Build Workspace", ownerId: "user_service_eval" });
  const source = await createImportedSource(workspace.id);
  const role = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Target",
    profileClass: "target"
  });

  await expect(
    profileBuildRepository.startProfileBuild({
      workspaceId: workspace.id,
      sourceDocumentIds: [source.sourceDocument.id],
      targetRoleIds: [role.id],
      contextRoleIds: [],
      otherRoleIds: [],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1"
    })
  ).rejects.toMatchObject({ code: "SPEAKER_BINDING_INCOMPLETE" } satisfies Partial<ProfileBuildRepositoryError>);
}

// Builds a ready-scope start payload so the single-flight tests can reissue the same start.
function readyBuildStartInput(scope: ReadyBuildScope) {
  return {
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  };
}

// Verifies a second start is rejected while the first run is still queued (single-flight pre-check),
// and the diagnostic message names the in-flight run id.
async function expectStartBuildRejectsSecondInFlightRun(): Promise<void> {
  const scope = await createReadyBuildScope();
  const first = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));

  const error = await profileBuildRepository
    .startProfileBuild(readyBuildStartInput(scope))
    .then(() => undefined)
    .catch((caught: unknown) => caught);

  expect(error).toBeInstanceOf(ProfileBuildRepositoryError);
  expect((error as ProfileBuildRepositoryError).code).toBe("PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT");
  expect((error as ProfileBuildRepositoryError).message).toContain(first.run.id);
}

// Verifies the single-flight gate reopens once the in-flight run reaches a terminal state.
async function expectStartBuildRecoversAfterTerminalState(terminalStatus: "completed" | "failed" | "cancelled"): Promise<void> {
  const scope = await createReadyBuildScope();
  const first = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await pool.query("UPDATE profile_build_runs SET status = $2 WHERE id = $1", [first.run.id, terminalStatus]);

  const second = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));

  expect(second.run.status).toBe("queued");
  expect(second.run.id).not.toBe(first.run.id);
}

// Verifies two concurrent starts on one ready scope converge on the single-flight code regardless of
// which path (pre-check SELECT or 23505 index fallback) wins the race: exactly one run is created.
async function expectConcurrentStartsResolveToSingleFlight(): Promise<void> {
  const scope = await createReadyBuildScope();

  const results = await Promise.allSettled([
    profileBuildRepository.startProfileBuild(readyBuildStartInput(scope)),
    profileBuildRepository.startProfileBuild(readyBuildStartInput(scope))
  ]);

  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  expect(fulfilled).toHaveLength(1);
  expect(rejected).toHaveLength(1);
  expect(rejected[0]?.reason).toBeInstanceOf(ProfileBuildRepositoryError);
  expect((rejected[0]?.reason as ProfileBuildRepositoryError).code).toBe("PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT");

  const inFlightCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM profile_build_runs WHERE workspace_id = $1 AND status IN ('queued','running')",
    [scope.workspaceId]
  );
  expect(inFlightCount.rows[0]?.count).toBe(1);
}

// Verifies the bootstrap partial unique index itself rejects a second in-flight row for one workspace,
// proving the concurrency backstop is present in schemas created from the evergreen 0000 bootstrap.
async function expectSingleFlightIndexRejectsSecondInFlightInsert(): Promise<void> {
  const workspace = await workspaceRepository.createWorkspace({
    displayName: "Single Flight Index Workspace",
    ownerId: "user_service_eval"
  });
  const insertQueuedRun = (id: string): Promise<unknown> =>
    pool.query(
      `INSERT INTO profile_build_runs
         (id, workspace_id, source_document_ids, target_role_ids, status, policy_version, prompt_version)
       VALUES ($1, $2, '[]'::jsonb, '[]'::jsonb, 'queued', 'policy.v1', 'prompt.v1')`,
      [id, workspace.id]
    );

  await insertQueuedRun(`profile_build_run_${randomUUID()}`);
  const error = await insertQueuedRun(`profile_build_run_${randomUUID()}`)
    .then(() => undefined)
    .catch((caught: unknown) => caught);

  expect((error as { code?: string }).code).toBe("23505");
  expect((error as { constraint?: string }).constraint).toContain("single_flight");
}

// Verifies worker skeleton state is idempotent for duplicate start task delivery.
async function expectMarkStartedIsIdempotent(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  const first = await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const second = await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const toolCallCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const startStepCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'start_profile_build'",
    [started.run.id]
  );

  expect(first.run.status).toBe("running");
  expect(second.run.status).toBe("running");
  expect(first.workflowToolCalls).toHaveLength(9);
  expect(second.workflowToolCalls).toHaveLength(9);
  expect(toolCallCount.rows[0]?.count).toBe(9);
  expect(startStepCount.rows[0]?.count).toBe(1);
}

// Verifies the queued-to-running transition writes an honest startedAt distinct from the skeleton.
async function expectMarkStepRunningSetsHonestStartedAt(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const skeleton = await profileBuildRepository.getProfileBuildStep({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });

  const running = await profileBuildRepository.markProfileBuildStepRunning({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });

  expect(skeleton?.status).toBe("queued");
  expect(running?.status).toBe("running");
  expect(running?.startedAt).toBeDefined();
  expect(new Date(running?.startedAt ?? 0).getTime()).toBeGreaterThan(new Date(skeleton?.startedAt ?? 0).getTime());
}

// Verifies a second running-mark call is a no-op once the step is already running.
async function expectMarkStepRunningIsNoOpOnceRunning(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  const first = await profileBuildRepository.markProfileBuildStepRunning({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });
  const second = await profileBuildRepository.markProfileBuildStepRunning({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });
  const persisted = await profileBuildRepository.getProfileBuildStep({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });

  expect(first?.status).toBe("running");
  expect(second).toBeUndefined();
  expect(persisted?.startedAt).toBe(first?.startedAt);
}

// Verifies a running-mark call never resets a step that already reached a terminal status.
async function expectMarkStepRunningIsNoOpOnceTerminal(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const prepared = await profileBuildRepository.prepareProfileExtractionInput({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  await profileBuildRepository.recordProfileExtractionTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    providerSurfaceId: "profile.extract.signal.v1",
    promptTemplateId: "prompt.profile.extract.signal.v1",
    jsonSchemaId: "schema.profile.extract.signal.output.v1",
    policyVersion: "policy.v1",
    requestHash: prepared.requestHash,
    redactedRequest: { messageCount: prepared.messages.length },
    redactedResponse: { signalCount: 1 },
    parseStatus: "parsed",
    signalCount: 1,
    warningCount: 0
  });
  const beforeRunningMark = await profileBuildRepository.getProfileBuildStep({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });

  const runningMarkResult = await profileBuildRepository.markProfileBuildStepRunning({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });
  const afterRunningMark = await profileBuildRepository.getProfileBuildStep({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    stepName: "extract_profile_patch"
  });

  expect(beforeRunningMark?.status).toBe("succeeded");
  expect(runningMarkResult).toBeUndefined();
  expect(afterRunningMark).toEqual(beforeRunningMark);
}

// Verifies extraction input is prepared only after the build run is running.
async function expectPrepareExtractionInputReadsCanonicalContext(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });

  await expect(
    profileBuildRepository.prepareProfileExtractionInput({
      workspaceId: scope.workspaceId,
      profileBuildRunId: started.run.id
    })
  ).rejects.toMatchObject({ code: "PROFILE_BUILD_RUN_NOT_READY" } satisfies Partial<ProfileBuildRepositoryError>);

  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const prepared = await profileBuildRepository.prepareProfileExtractionInput({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  expect(prepared.requestHash).toHaveLength(64);
  expect(prepared.messages.map((message) => message.sourceMessageId)).toEqual(["m1", "m2", "m3"]);
  expect(prepared.speakerBindings).toHaveLength(3);
  expect(prepared.targetRoles).toEqual([{ id: scope.targetRoleId, displayName: "Target", profileClass: "target" }]);
}

// Verifies parsed extraction output writes trace and workflow state without product memory writes.
async function expectRecordExtractionTraceWritesTraceOnly(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1",
    modelRef: "model.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const prepared = await profileBuildRepository.prepareProfileExtractionInput({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const result = await profileBuildRepository.recordProfileExtractionTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    providerSurfaceId: "profile.extract.signal.v1",
    promptTemplateId: "prompt.profile.extract.signal.v1",
    jsonSchemaId: "schema.profile.extract.signal.output.v1",
    policyVersion: "policy.v1",
    modelRef: "model.v1",
    requestHash: prepared.requestHash,
    redactedRequest: { messageCount: prepared.messages.length },
    redactedResponse: { signalCount: 1 },
    parseStatus: "parsed",
    tokenUsage: { total_tokens: 20 },
    latencyMs: 50,
    signalCount: 1,
    warningCount: 0
  });
  const noMemoryWrites = await countProductMemoryRows(started.run.id);

  expect(result.providerTrace.parseStatus).toBe("parsed");
  expect(result.step).toMatchObject({ stepName: "extract_profile_patch", status: "succeeded" });
  expect(result.workflowToolCall).toMatchObject({ toolName: "extract_profile_patch", status: "succeeded" });
  expect(noMemoryWrites).toEqual({
    evidenceRefs: 0,
    observationRecords: 0,
    personaDocuments: 0,
    personaVersionCommits: 0,
    personaHeads: 0
  });
}

// Verifies rejected extraction output is traced without product memory writes.
async function expectRejectedExtractionTraceWritesNoMemory(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const prepared = await profileBuildRepository.prepareProfileExtractionInput({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const result = await profileBuildRepository.recordProfileExtractionTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    providerSurfaceId: "profile.extract.signal.v1",
    promptTemplateId: "prompt.profile.extract.signal.v1",
    jsonSchemaId: "schema.profile.extract.signal.output.v1",
    policyVersion: "policy.v1",
    requestHash: prepared.requestHash,
    redactedRequest: { messageCount: prepared.messages.length },
    redactedResponse: { rawTextLength: 16 },
    parseStatus: "rejected",
    rejectionReason: "schema parse failed",
    signalCount: 0,
    warningCount: 0
  });
  const noMemoryWrites = await countProductMemoryRows(started.run.id);

  expect(result.providerTrace).toMatchObject({ parseStatus: "rejected", rejectionReason: "schema parse failed" });
  expect(result.step.status).toBe("rejected");
  expect(result.workflowToolCall.status).toBe("rejected");
  expect(noMemoryWrites.observationRecords).toBe(0);
  expect(noMemoryWrites.evidenceRefs).toBe(0);
}

// Verifies the backend verifier accepts an exact quote and writes durable read-model rows.
async function expectVerifierAcceptsExactQuote(): Promise<void> {
  const scope = await createRunningBuildScope();
  const result = await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "dialogue_style",
      claim: "Target prefers concise samples.",
      messageId: "m1",
      quote: "A sample"
    })
  });
  const counts = await countCandidateRows(scope.profileBuildRunId);

  expect(result.step).toMatchObject({ stepName: "verify_candidate_signals", status: "succeeded" });
  expect(result.workflowToolCall).toMatchObject({ toolName: "verify_candidate_signals", status: "succeeded" });
  expect(result.candidateDetail.summaries).toContainEqual(
    expect.objectContaining({ targetRoleId: scope.targetRoleId, section: "dialogue_style", totalCount: 1, acceptedCount: 1, rejectedCount: 0 })
  );
  expect(counts).toMatchObject({ evidenceRefs: 1, observationRecords: 1, personEvidenceIndex: 1, rejectedObservations: 0 });
}

// Verifies quote mismatch is rejected and does not create evidence refs.
async function expectVerifierRejectsQuoteMismatch(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "dialogue_style",
      claim: "Target prefers unsupported text.",
      messageId: "m1",
      quote: "not present in canonical message"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);
  const counts = await countCandidateRows(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "quote_mismatch" });
  expect(counts.evidenceRefs).toBe(0);
}

// Verifies messages outside the selected build scope are rejected.
// The quote must not be a verbatim substring of any build-scope message; otherwise B3 deterministic
// pointer repair would relocate the mis-transcribed messageId (see expectVerifierRepairsUniquelyLocatableMessageId).
async function expectVerifierRejectsMessageOutsideBuildScope(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "role_profile",
      claim: "Target has an out-of-scope claim.",
      messageId: "missing_message",
      quote: "phrase absent from every build-scope message"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "message_outside_build_scope" });
}

// Verifies B3 deterministic pointer repair: a candidate whose messageId misses build scope but whose
// quote uniquely and exactly locates one message is repaired and accepted at zero model cost (ADR-013).
async function expectVerifierRepairsUniquelyLocatableMessageId(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "role_profile",
      claim: "Target states a locatable fact with a mis-transcribed message id.",
      messageId: "missing_message",
      quote: "A sample"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);
  const counts = await countCandidateRows(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "validated", rejection_reason: null });
  expect(counts).toMatchObject({ evidenceRefs: 1, observationRecords: 1, personEvidenceIndex: 1, rejectedObservations: 0 });
}

// Verifies other-role evidence cannot become profile memory.
async function expectVerifierRejectsOtherRoleEvidence(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "dialogue_style",
      claim: "Other speaker should not update the target.",
      messageId: "m3",
      quote: "C sample"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "other_role_excluded" });
}

// Verifies missing confirmed speaker binding is rejected during verification.
async function expectVerifierRejectsUnboundSpeaker(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query(
    `DELETE FROM speaker_role_bindings
     WHERE workspace_id = $1 AND source_document_id = $2 AND workspace_role_id = $3`,
    [scope.workspaceId, scope.sourceDocumentId, scope.targetRoleId]
  );
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "dialogue_style",
      claim: "Unbound speaker should reject.",
      messageId: "m1",
      quote: "A sample"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "speaker_binding_missing" });
}

// Verifies context roles are allowed only as relationship counterpart evidence.
async function expectVerifierAcceptsContextCounterpartOnlyForRelationshipMemory(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: {
      signals: [
        {
          targetRoleHint: "Target",
          section: "relationship_memory",
          observations: [
            {
              claim: "Target coordinates with Context.",
              evidencePointers: [{ messageId: "m2", quote: "B sample", role: "support" }],
              scopeHint: { counterpartSpeakerLabel: "Speaker B" }
            }
          ]
        }
      ]
    }
  });
  const counts = await countCandidateRows(scope.profileBuildRunId);

  expect(counts).toMatchObject({ observationRecords: 1, rejectedObservations: 0, evidenceRefs: 1, personEvidenceIndex: 1 });
}

// Verifies merge input exposes context role aliases for accepted relationship scope resolution.
async function expectMergeInputIncludesContextCounterpartCandidates(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: {
      signals: [
        {
          targetRoleHint: "Target",
          section: "relationship_memory",
          observations: [
            {
              claim: "Target asks Context for help.",
              evidencePointers: [{ messageId: "m1", quote: "A sample", role: "support" }],
              scopeHint: { counterpartSpeakerLabel: "Speaker B" }
            }
          ]
        }
      ]
    }
  });

  const mergeInput = await profileBuildRepository.getProfileMergeInput({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    targetRoleId: scope.targetRoleId
  });

  expect(mergeInput.acceptedObservations).toHaveLength(1);
  expect(mergeInput.counterpartCandidates).toContainEqual({
    roleId: scope.contextRoleId,
    labels: ["Context", "Speaker B"]
  });
}

// Locks the target-class inclusion in buildMergeCounterpartCandidates: a target-bound speaker (Speaker A
// -> Target) must surface as a counterpart candidate so a dual-target build can resolve one target as
// another's relationship counterpart. Reverting the `|| target` filter to context-only would drop this
// entry and fail here, where the context-only assertion above would still pass.
async function expectMergeInputIncludesTargetCounterpartCandidates(): Promise<void> {
  const scope = await createRunningBuildScope();

  const mergeInput = await profileBuildRepository.getProfileMergeInput({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    targetRoleId: scope.targetRoleId
  });

  expect(mergeInput.counterpartCandidates).toContainEqual({
    roleId: scope.targetRoleId,
    labels: ["Speaker A", "Target"]
  });
}

// Verifies unsupported quantitative claims are rejected with a backend reason.
async function expectVerifierRejectsUnsupportedNumericClaim(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "decision_action",
      claim: "Target is 100% concise every day.",
      messageId: "m1",
      quote: "A sample"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);
  const counts = await countCandidateRows(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "unsupported_numeric_or_frequency_claim" });
  expect(counts.evidenceRefs).toBe(1);
  expect(counts.personEvidenceIndex).toBe(0);
}

// Verifies duplicate candidates are stored once through deterministic ids.
async function expectVerifierDedupesDuplicateCandidates(): Promise<void> {
  const scope = await createRunningBuildScope();
  const duplicateObservation = {
    claim: "Target repeats one candidate.",
    evidencePointers: [{ messageId: "m1", quote: "A sample" }]
  };
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: {
      signals: [
        {
          targetRoleHint: "Target",
          section: "dialogue_style",
          observations: [duplicateObservation, duplicateObservation]
        }
      ]
    }
  });
  const counts = await countCandidateRows(scope.profileBuildRunId);

  expect(counts).toMatchObject({ evidenceRefs: 1, observationRecords: 1, personEvidenceIndex: 1 });
}

// Verifies a changed PersonaDocument creates commit, document, blocks, head, audit, and completed run state.
async function expectSavePersonaVersionCreatesCommitDocumentAndHead(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const document = validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_save_1", scope.contextRoleId);
  const result = await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: document,
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });
  const counts = await countVersionRows(scope.workspaceId, scope.targetRoleId, started.run.id);

  expect(result.status).toBe("completed");
  expect(result.commit).toMatchObject({ id: "commit_save_1", commitNumber: 1, trigger: "conversation_profile_merge" });
  expect(result.document).toMatchObject({ personaCommitId: "commit_save_1" });
  expect(result.head).toMatchObject({ activeCommitId: "commit_save_1" });
  expect(result.headMovementAuditId).toMatch(/^head_audit_/);
  expect(result.run.status).toBe("completed");
  expect(counts).toMatchObject({ commits: 1, documents: 1, heads: 1, audits: 1, profileBlocks: 5 });
}

// Verifies the NL memory-note render: anchors, the ADR-019 B2 two-tier tone layout driven by
// profileChangeSummary.recentTonePatternIds, and the relationship 对方眼中的TA statement line.
async function expectSavePersonaVersionRendersNlMemoryNotes(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });
  const document: PersonaDocument = validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_nl_render_1", scope.contextRoleId);
  document.dialogueStyleProfile.tonePatterns = [
    { patternId: "pattern_tone_recent", summary: "Recently observed sharper tone.", examples: ["Sharper sample"], limits: [] },
    { patternId: "pattern_tone_stable", summary: "Keeps responses concise.", examples: ["A sample"], limits: [] }
  ];
  document.relationshipMemories[0]!.entries[0]!.perceivedCounterpartView = [
    { viewId: "perceived_view_1", statement: "对方认为目标人物值得信赖。", evidenceRefs: [{ messageId: "message_1", quote: "原话引用" }] }
  ];
  // E3 decision per-record split: two records must produce two decision_action rows with distinct
  // sortable topic_key values ordered by importOrdinal (zero-padded so lexical order matches numeric).
  document.decisionActionProfile = {
    currentSummary: "Evidence-oriented.",
    records: [
      {
        entryId: "decision_record_1",
        importOrdinal: 1,
        sourceDocumentIds: ["source_doc_1"],
        subject: "Planning",
        summary: "Weighs evidence before deciding.",
        content: "Weighs evidence before committing to a plan."
      },
      {
        entryId: "decision_record_2",
        importOrdinal: 2,
        sourceDocumentIds: ["source_doc_1"],
        subject: "Escalation",
        summary: "Escalates blockers quickly.",
        content: "Escalates blockers to the team without delay."
      }
    ]
  };
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: document,
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["dialogue_style"], recentTonePatternIds: ["pattern_tone_recent"] }
  });
  const blocks = await pool.query<{ section: string; content: string }>(
    `SELECT section, content FROM persona_profile_blocks WHERE persona_commit_id = 'commit_nl_render_1'`
  );
  const bySection = new Map(blocks.rows.map((row) => [row.section, row.content]));
  const dialogue = bySection.get("dialogue_style") ?? "";
  const relationship = bySection.get("relationship_memory") ?? "";

  expect(dialogue).toContain("renderVersion: nl-memory-note.v2");
  expect(dialogue).toContain("近期语气基调");
  expect(dialogue).toContain("一贯语气基调");
  expect(dialogue.indexOf("Recently observed sharper tone.")).toBeLessThan(dialogue.indexOf("Keeps responses concise."));
  // nl-memory-note.v2 (087 D1): the verbatim 语感样本 (voice-sample) section is no longer rendered
  // into the chat supply block; the shared frozen label is the single source of truth.
  expect(dialogue).not.toContain(DIALOGUE_SAMPLE_LABEL);
  expect(dialogue).not.toContain("stableStringify");
  expect(relationship).toContain("[ProfileBlock]");
  expect(relationship).toContain("section: relationship_memory");
  expect(relationship).toContain(`direction: ${scope.targetRoleId} -> ${scope.contextRoleId}`);
  expect(relationship).toContain("对方眼中的TA：");
  expect(relationship).toContain("对方认为目标人物值得信赖。");
  expect(relationship).not.toContain("原话引用");

  const decisionRows = await pool.query<{ topicKey: string; content: string }>(
    `SELECT topic_key AS "topicKey", content
       FROM persona_profile_blocks
      WHERE persona_commit_id = 'commit_nl_render_1' AND section = 'decision_action'
      ORDER BY topic_key ASC`
  );
  expect(decisionRows.rows).toHaveLength(2);
  expect(decisionRows.rows[0]!.topicKey).toBe("decision:000001:decision_record_1");
  expect(decisionRows.rows[1]!.topicKey).toBe("decision:000002:decision_record_2");
  expect(decisionRows.rows[0]!.topicKey < decisionRows.rows[1]!.topicKey).toBe(true);
  expect(decisionRows.rows[0]!.content).toContain("section: decision_action");
  expect(decisionRows.rows[0]!.content).toContain("决策记忆概要：Evidence-oriented.");
  expect(decisionRows.rows[0]!.content).toContain("情境「Planning」（段序 1）");
  expect(decisionRows.rows[1]!.content).toContain("情境「Escalation」（段序 2）");
}

// Verifies duplicate document content does not create a second commit.
async function expectSavePersonaVersionDuplicateHashCompletesNoDelta(): Promise<void> {
  const scope = await createReadyBuildScope();
  const firstRun = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: firstRun.run.id });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: firstRun.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_duplicate_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: firstRun.run.id },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });

  const secondRun = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: secondRun.run.id });
  const duplicate = await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: secondRun.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_duplicate_2", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: secondRun.run.id },
    profileChangeSummary: { changedSections: [] }
  });
  const counts = await countVersionRows(scope.workspaceId, scope.targetRoleId, secondRun.run.id);

  expect(duplicate.status).toBe("completed_no_delta");
  expect(duplicate.commit?.id).toBe("commit_duplicate_1");
  expect(duplicate.run.status).toBe("completed_no_delta");
  expect(counts.commits).toBe(1);
  expect(counts.documents).toBe(1);
}

// 092 R6: a save with finalizeRunStatus=false persists the version/head/blocks per target but defers the
// run terminal-status write, so the run stays running until finalizeProfileBuildRunCompleted advances it.
// The aggregate write is idempotent (a second call keeps it completed).
async function expectSaveVersionWithoutFinalizeDefersTerminalStatus(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });

  const result = await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    finalizeRunStatus: false,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_defer_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });

  // The commit outcome is completed, but the run itself is still running (terminal write deferred).
  expect(result.status).toBe("completed");
  expect(result.run.status).toBe("running");
  const midRun = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  expect(midRun.rows[0]?.status).toBe("running");
  const counts = await countVersionRows(scope.workspaceId, scope.targetRoleId, started.run.id);
  expect(counts).toMatchObject({ commits: 1, documents: 1, heads: 1, audits: 1 });

  const finalized = await profileBuildRepository.finalizeProfileBuildRunCompleted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    resultSummary: { status: "completed", committedTargetRoleIds: [scope.targetRoleId] }
  });
  expect(finalized.run.status).toBe("completed");
  const finalRun = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  expect(finalRun.rows[0]?.status).toBe("completed");

  // Idempotent re-finalize (crash-redelivery re-reaches the aggregate write) keeps it completed.
  const refinalized = await profileBuildRepository.finalizeProfileBuildRunCompleted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    resultSummary: { status: "completed", committedTargetRoleIds: [scope.targetRoleId] }
  });
  expect(refinalized.run.status).toBe("completed");
}

// 092 R6: in a double-target run the first target's save leaves the run running, the second target's save
// also leaves it running, and only the post-loop aggregate finalize advances it to completed.
async function expectDoubleTargetStaysRunningUntilAggregateFinalize(): Promise<void> {
  const scope = await createReadyBuildScope();
  const secondTarget = await roleRepository.createWorkspaceRole({
    workspaceId: scope.workspaceId,
    displayName: "Target Two",
    profileClass: "target"
  });
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId, secondTarget.id],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });

  const first = await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    finalizeRunStatus: false,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_dt_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });
  expect(first.run.status).toBe("running");
  const afterFirst = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  expect(afterFirst.rows[0]?.status).toBe("running");

  const second = await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: secondTarget.id,
    finalizeRunStatus: false,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, secondTarget.id, "commit_dt_2", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });
  expect(second.run.status).toBe("running");
  const afterSecond = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  expect(afterSecond.rows[0]?.status).toBe("running");

  const finalized = await profileBuildRepository.finalizeProfileBuildRunCompleted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    resultSummary: { status: "completed", committedTargetRoleIds: [scope.targetRoleId, secondTarget.id] }
  });
  expect(finalized.run.status).toBe("completed");
}

// 092 R6 terminal-write guard: finalizeProfileBuildRunCompleted against a reclaimed-failed run throws and
// never resurrects the run to completed.
async function expectFinalizeRunCompletedRejectsTerminalRun(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query("UPDATE profile_build_runs SET status = 'failed' WHERE id = $1", [scope.profileBuildRunId]);

  await expect(
    profileBuildRepository.finalizeProfileBuildRunCompleted({
      workspaceId: scope.workspaceId,
      profileBuildRunId: scope.profileBuildRunId,
      resultSummary: { status: "completed" }
    })
  ).rejects.toMatchObject({ code: "PROFILE_BUILD_RUN_ALREADY_TERMINAL" } satisfies Partial<ProfileBuildRepositoryError>);

  const run = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [scope.profileBuildRunId]);
  expect(run.rows[0]?.status).toBe("failed");
}

// Verifies invalid target role saves roll back without moving heads.
async function expectSavePersonaVersionRejectsContextRoleWithoutPartialRows(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  await expect(
    profileBuildRepository.savePersonaVersion({
      workspaceId: scope.workspaceId,
      profileBuildRunId: started.run.id,
      targetRoleId: scope.contextRoleId,
      documentVersion: personaDocumentVersion,
      personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.contextRoleId, "commit_invalid_1", scope.targetRoleId),
      sourceManifest: { profileBuildRunId: started.run.id },
      profileChangeSummary: { changedSections: ["role_profile"] }
    })
  ).rejects.toMatchObject({ code: "ROLE_CLASS_MISMATCH" } satisfies Partial<ProfileBuildRepositoryError>);

  const counts = await countVersionRows(scope.workspaceId, scope.contextRoleId, started.run.id);
  expect(counts).toMatchObject({ commits: 0, documents: 0, heads: 0, audits: 0, profileBlocks: 0 });
}

// Verifies restoring a previous commit moves only the head and audit rows.
async function expectRestorePersonaHeadMovesHeadWithoutNewCommit(): Promise<void> {
  const scope = await createReadyBuildScope();
  const firstRun = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: firstRun.run.id });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: firstRun.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_restore_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: firstRun.run.id },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });

  const secondRun = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  const changedDocument = validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_restore_2", scope.contextRoleId);
  changedDocument.roleProfile.summary = "Practical, concise, and restore-aware.";
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: secondRun.run.id });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: secondRun.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: changedDocument,
    sourceManifest: { profileBuildRunId: secondRun.run.id },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });

  const beforeRestore = await countVersionRows(scope.workspaceId, scope.targetRoleId, secondRun.run.id);
  const result = await profileBuildRepository.restorePersonaHead({
    workspaceId: scope.workspaceId,
    targetRoleId: scope.targetRoleId,
    toCommitId: "commit_restore_1",
    requestedBy: "user"
  });
  const afterRestore = await countVersionRows(scope.workspaceId, scope.targetRoleId, secondRun.run.id);

  expect(result.head.activeCommitId).toBe("commit_restore_1");
  expect(result.headMovementAudit).toMatchObject({
    fromCommitId: "commit_restore_2",
    toCommitId: "commit_restore_1",
    reason: "restore",
    requestedBy: "user"
  });
  expect(afterRestore.commits).toBe(beforeRestore.commits);
  expect(afterRestore.documents).toBe(beforeRestore.documents);
  expect(afterRestore.profileBlocks).toBe(beforeRestore.profileBlocks);
  expect(afterRestore.heads).toBe(beforeRestore.heads);
  expect(afterRestore.audits).toBe(beforeRestore.audits + 1);
}

// Verifies retention cleanup discards source text without deleting persona versions.
async function expectRetentionCleanupDiscardsSourceWithoutDeletingDocuments(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_retention_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });

  const result = await profileBuildRepository.cleanupSourceRetentionAfterMerge({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const source = await pool.query<{ lifecycleStatus: string; storageUri: string | null }>(
    `SELECT lifecycle_status AS "lifecycleStatus", storage_uri AS "storageUri"
     FROM source_documents
     WHERE workspace_id = $1 AND id = $2`,
    [scope.workspaceId, scope.sourceDocumentId]
  );
  const messages = await pool.query<{ text: string; retentionExpiresAt: Date | null }>(
    `SELECT text, retention_expires_at AS "retentionExpiresAt"
     FROM canonical_conversation_messages
     WHERE workspace_id = $1 AND source_document_id = $2
     ORDER BY order_index ASC`,
    [scope.workspaceId, scope.sourceDocumentId]
  );
  const counts = await countVersionRows(scope.workspaceId, scope.targetRoleId, started.run.id);
  const rerun = await profileBuildRepository.cleanupSourceRetentionAfterMerge({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  expect(result).toMatchObject({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    discardedSourceDocumentIds: [scope.sourceDocumentId],
    redactedCanonicalMessageCount: 3
  });
  expect(source.rows[0]).toMatchObject({ lifecycleStatus: "discarded", storageUri: null });
  expect(messages.rows).toHaveLength(3);
  expect(messages.rows.every((message) => message.text === "[discarded after successful merge]")).toBe(true);
  expect(messages.rows.every((message) => message.retentionExpiresAt instanceof Date)).toBe(true);
  expect(counts).toMatchObject({ commits: 1, documents: 1, heads: 1, audits: 1, profileBlocks: 5 });
  expect(rerun.discardedSourceDocumentIds).toEqual([]);
  expect(rerun.redactedCanonicalMessageCount).toBe(0);
}

// Verifies discarded source text cannot be queued for another Profile Build.
async function expectStartBuildRejectsDiscardedSource(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_discarded_rebuild_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });
  await profileBuildRepository.cleanupSourceRetentionAfterMerge({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  await expect(
    profileBuildRepository.startProfileBuild({
      workspaceId: scope.workspaceId,
      sourceDocumentIds: [scope.sourceDocumentId],
      targetRoleIds: [scope.targetRoleId],
      contextRoleIds: [scope.contextRoleId],
      otherRoleIds: [],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1"
    })
  ).rejects.toMatchObject({ code: "SOURCE_DOCUMENT_NOT_READY" } satisfies Partial<ProfileBuildRepositoryError>);
}

// Counts version-save rows for one target role.
async function countVersionRows(
  workspaceId: string,
  targetRoleId: string,
  profileBuildRunId: string
): Promise<{ commits: number; documents: number; heads: number; audits: number; profileBlocks: number; saveToolCalls: number }> {
  const [commits, documents, heads, audits, profileBlocks, saveToolCalls] = await Promise.all([
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_version_commits WHERE workspace_id = $1 AND target_role_id = $2", [
      workspaceId,
      targetRoleId
    ]),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_documents WHERE workspace_id = $1 AND target_role_id = $2", [
      workspaceId,
      targetRoleId
    ]),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_heads WHERE workspace_id = $1 AND target_role_id = $2", [
      workspaceId,
      targetRoleId
    ]),
    pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM persona_head_move_audits WHERE workspace_id = $1 AND target_role_id = $2",
      [workspaceId, targetRoleId]
    ),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_profile_blocks WHERE workspace_id = $1 AND target_role_id = $2", [
      workspaceId,
      targetRoleId
    ]),
    pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1 AND tool_name = 'save_persona_version'",
      [profileBuildRunId]
    )
  ]);

  return {
    commits: commits.rows[0]?.count ?? 0,
    documents: documents.rows[0]?.count ?? 0,
    heads: heads.rows[0]?.count ?? 0,
    audits: audits.rows[0]?.count ?? 0,
    profileBlocks: profileBlocks.rows[0]?.count ?? 0,
    saveToolCalls: saveToolCalls.rows[0]?.count ?? 0
  };
}

// Counts product-memory rows that Task 12 must not create.
async function countProductMemoryRows(profileBuildRunId: string): Promise<{
  evidenceRefs: number;
  observationRecords: number;
  personaDocuments: number;
  personaVersionCommits: number;
  personaHeads: number;
}> {
  const [evidenceRefs, observationRecords, personaDocuments, personaVersionCommits, personaHeads] = await Promise.all([
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM evidence_refs"),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM observation_records WHERE profile_build_run_id = $1", [
      profileBuildRunId
    ]),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_documents"),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_version_commits"),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM persona_heads")
  ]);

  return {
    evidenceRefs: evidenceRefs.rows[0]?.count ?? 0,
    observationRecords: observationRecords.rows[0]?.count ?? 0,
    personaDocuments: personaDocuments.rows[0]?.count ?? 0,
    personaVersionCommits: personaVersionCommits.rows[0]?.count ?? 0,
    personaHeads: personaHeads.rows[0]?.count ?? 0
  };
}

// Creates a running build run ready for direct verifier service tests.
async function createRunningBuildScope(): Promise<RunningBuildScope> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  return { ...scope, profileBuildRunId: started.run.id };
}

// Builds a single-signal extraction fixture for verifier tests.
function signalSetWithObservation(input: {
  claim: string;
  messageId: string;
  quote: string;
  section: "role_profile" | "dialogue_style" | "decision_action" | "relationship_memory" | "topic_memory";
  targetRoleHint: string;
}) {
  return {
    signals: [
      {
        targetRoleHint: input.targetRoleHint,
        section: input.section,
        observations: [
          {
            claim: input.claim,
            evidencePointers: [{ messageId: input.messageId, quote: input.quote }]
          }
        ]
      }
    ]
  };
}

// Counts verifier-owned rows for one build run.
async function countCandidateRows(profileBuildRunId: string): Promise<{
  evidenceRefs: number;
  observationRecords: number;
  personEvidenceIndex: number;
  rejectedObservations: number;
}> {
  const [evidenceRefs, observationRecords, personEvidenceIndex, rejectedObservations] = await Promise.all([
    pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM evidence_refs er
       JOIN observation_records obs ON obs.evidence_ref_ids ? er.id
       WHERE obs.profile_build_run_id = $1`,
      [profileBuildRunId]
    ),
    pool.query<{ count: number }>("SELECT count(*)::int AS count FROM observation_records WHERE profile_build_run_id = $1", [
      profileBuildRunId
    ]),
    pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM person_evidence_index pei
       JOIN observation_records obs ON obs.id = pei.observation_record_id
       WHERE obs.profile_build_run_id = $1`,
      [profileBuildRunId]
    ),
    pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM observation_records WHERE profile_build_run_id = $1 AND validation_status = 'rejected'",
      [profileBuildRunId]
    )
  ]);

  return {
    evidenceRefs: evidenceRefs.rows[0]?.count ?? 0,
    observationRecords: observationRecords.rows[0]?.count ?? 0,
    personEvidenceIndex: personEvidenceIndex.rows[0]?.count ?? 0,
    rejectedObservations: rejectedObservations.rows[0]?.count ?? 0
  };
}

// Reads the only observation record for focused verifier rejection tests.
async function readSingleObservation(profileBuildRunId: string): Promise<{ validation_status: string; rejection_reason: string | null }> {
  const result = await pool.query<{ validation_status: string; rejection_reason: string | null }>(
    `SELECT validation_status, rejection_reason
     FROM observation_records
     WHERE profile_build_run_id = $1`,
    [profileBuildRunId]
  );
  const row = result.rows[0];
  if (row === undefined || result.rows.length !== 1) {
    throw new Error(`Expected exactly one observation record for '${profileBuildRunId}'.`);
  }

  return row;
}

interface RunningTwoSourceBuildScope {
  workspaceId: string;
  sourceDocumentId1: string;
  sourceDocumentId2: string;
  targetRoleId: string;
  profileBuildRunId: string;
}

// Creates two sources with colliding source-local message ids and a running two-source build.
async function createRunningTwoSourceBuildScope(): Promise<RunningTwoSourceBuildScope> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Two Source WS", ownerId: "user_service_eval" });
  const source1 = await createImportedSource(workspace.id);
  const source2 = await createSecondImportedSource(workspace.id);
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Target",
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Context",
    profileClass: "context"
  });
  for (const sourceDocumentId of [source1.sourceDocument.id, source2.sourceDocument.id]) {
    const speakers = await roleRepository.listSourceSpeakers(workspace.id, sourceDocumentId);
    for (const draft of [
      { sourceSpeakerId: findSpeakerId(speakers, "Speaker A"), request: { decision: "bind_existing_target", roleId: targetRole.id } as const },
      { sourceSpeakerId: findSpeakerId(speakers, "Speaker B"), request: { decision: "bind_existing_context", roleId: contextRole.id } as const },
      { sourceSpeakerId: findSpeakerId(speakers, "Speaker C"), request: { decision: "other" } as const }
    ]) {
      await roleRepository.saveSpeakerBindingDraft({
        workspaceId: workspace.id,
        sourceDocumentId,
        sourceSpeakerId: draft.sourceSpeakerId,
        request: draft.request
      });
    }
    await roleRepository.commitSourceSpeakerBindings({ workspaceId: workspace.id, sourceDocumentId });
  }
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: workspace.id,
    sourceDocumentIds: [source1.sourceDocument.id, source2.sourceDocument.id],
    targetRoleIds: [targetRole.id],
    contextRoleIds: [contextRole.id],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: workspace.id,
    profileBuildRunId: started.run.id
  });

  return {
    workspaceId: workspace.id,
    sourceDocumentId1: source1.sourceDocument.id,
    sourceDocumentId2: source2.sourceDocument.id,
    targetRoleId: targetRole.id,
    profileBuildRunId: started.run.id
  };
}

// Verifies qualified src{N}:id references resolve across colliding multi-source message ids.
async function expectVerifierAcceptsQualifiedMessageIdAcrossSources(): Promise<void> {
  const scope = await createRunningTwoSourceBuildScope();
  const sortedSourceIds = [scope.sourceDocumentId1, scope.sourceDocumentId2].sort();
  const source2Index = sortedSourceIds.indexOf(scope.sourceDocumentId2) + 1;
  const result = await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "role_profile",
      claim: "Target states a second-source fact.",
      messageId: `src${source2Index}:m1`,
      quote: "A second sample"
    })
  });

  expect(result.candidateDetail.summaries).toContainEqual(
    expect.objectContaining({ targetRoleId: scope.targetRoleId, section: "role_profile", totalCount: 1, acceptedCount: 1, rejectedCount: 0 })
  );
}

// Verifies bare colliding message ids stay conservatively rejected in multi-source builds.
async function expectVerifierRejectsAmbiguousBareMessageIdAcrossSources(): Promise<void> {
  const scope = await createRunningTwoSourceBuildScope();
  await profileBuildRepository.verifyProfileExtractionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "role_profile",
      claim: "Ambiguous bare id must not resolve.",
      messageId: "m1",
      quote: "A sample"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "message_outside_build_scope" });
}

// Creates a source, roles, and confirmed bindings ready for profile build.
async function createReadyBuildScope(): Promise<ReadyBuildScope> {
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Ready Build Workspace", ownerId: "user_service_eval" });
  const source = await createImportedSource(workspace.id);
  const sourceSpeakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Target",
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Context",
    profileClass: "context"
  });
  for (const draft of [
    { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker A"), request: { decision: "bind_existing_target", roleId: targetRole.id } as const },
    { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker B"), request: { decision: "bind_existing_context", roleId: contextRole.id } as const },
    { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker C"), request: { decision: "other" } as const }
  ]) {
    await roleRepository.saveSpeakerBindingDraft({
      workspaceId: workspace.id,
      sourceDocumentId: source.sourceDocument.id,
      sourceSpeakerId: draft.sourceSpeakerId,
      request: draft.request
    });
  }
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id
  });

  return {
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    targetRoleId: targetRole.id,
    contextRoleId: contextRole.id
  };
}

// Creates an imported canonical source with three speakers.
async function createImportedSource(workspaceId: string): ReturnType<SourceImportRepository["persistImportedSource"]> {
  return sourceRepository.persistImportedSource({
    workspaceId,
    sourceKind: "uploaded_conversation",
    filename: "profile-build.jsonl",
    rawTextHash: "sha256:profile-build",
    storageUri: `artifact://local/workspaces/${workspaceId}/sources/profile-build.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: "Speaker A", sampleText: "A sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker B", sampleText: "B sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker C", sampleText: "C sample", messageCount: 1 }
    ],
    messages: [
      {
        sourceMessageId: "m1",
        orderIndex: 0,
        sourceSpeakerLabel: "Speaker A",
        text: "A sample",
        replyTo: [],
        sourceSpan: { lineNumber: 1 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: "m2",
        orderIndex: 1,
        sourceSpeakerLabel: "Speaker B",
        text: "B sample",
        replyTo: [],
        sourceSpan: { lineNumber: 2 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: "m3",
        orderIndex: 2,
        sourceSpeakerLabel: "Speaker C",
        text: "C sample",
        replyTo: [],
        sourceSpan: { lineNumber: 3 },
        parserQuality: "normalized",
        messageType: "human_message"
      }
    ],
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: 3,
      speakerCount: 3,
      warnings: []
    }
  });
}

// Creates a second imported source whose source-local ids collide with createImportedSource.
async function createSecondImportedSource(workspaceId: string): ReturnType<SourceImportRepository["persistImportedSource"]> {
  return sourceRepository.persistImportedSource({
    workspaceId,
    sourceKind: "uploaded_conversation",
    filename: "profile-build-second.jsonl",
    rawTextHash: "sha256:profile-build-second",
    storageUri: `artifact://local/workspaces/${workspaceId}/sources/profile-build-second.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: "Speaker A", sampleText: "A second sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker B", sampleText: "B second sample", messageCount: 1 },
      { sourceSpeakerLabel: "Speaker C", sampleText: "C second sample", messageCount: 1 }
    ],
    messages: [
      {
        sourceMessageId: "m1",
        orderIndex: 0,
        sourceSpeakerLabel: "Speaker A",
        text: "A second sample",
        replyTo: [],
        sourceSpan: { lineNumber: 1 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: "m2",
        orderIndex: 1,
        sourceSpeakerLabel: "Speaker B",
        text: "B second sample",
        replyTo: [],
        sourceSpan: { lineNumber: 2 },
        parserQuality: "normalized",
        messageType: "human_message"
      },
      {
        sourceMessageId: "m3",
        orderIndex: 2,
        sourceSpeakerLabel: "Speaker C",
        text: "C second sample",
        replyTo: [],
        sourceSpan: { lineNumber: 3 },
        parserQuality: "normalized",
        messageType: "human_message"
      }
    ],
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: 3,
      speakerCount: 3,
      warnings: []
    }
  });
}

// Builds a valid PersonaDocument fixture for version-save tests.
function validPersonaDocumentFor(workspaceId: string, targetRoleId: string, commitId: string, contextRoleId: string) {
  const fact = { factId: "fact_1", statement: "Target prefers practical answers.", sourceSummary: "merged source" };
  const pattern = { patternId: "pattern_1", summary: "Keeps responses concise.", examples: ["A sample"], limits: ["Do not overstate"] };

  return {
    workspaceId,
    targetRoleId,
    personaCommitId: commitId,
    roleProfile: {
      summary: "Practical and concise.",
      identityFacts: [fact],
      valuesAndMotivations: [pattern],
      preferencesAndBoundaries: [pattern]
    },
    dialogueStyleProfile: {
      summary: "Direct.",
      tonePatterns: [pattern],
      expressionPatterns: [pattern],
      repairAndBoundaryPatterns: [pattern]
    },
    decisionActionProfile: {
      currentSummary: "Evidence-oriented.",
      records: [
        {
          entryId: "decision_record_1",
          importOrdinal: 1,
          sourceDocumentIds: ["source_doc_1"],
          subject: "Planning",
          summary: "Weighs evidence before deciding.",
          content: "Weighs evidence before committing to a plan."
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: contextRoleId,
        currentSummary: "Coordinates with context role.",
        entries: [
          {
            entryId: `relationship_entry_${contextRoleId}`,
            importOrdinal: 1,
            sourceDocumentIds: ["source_doc_1"],
            summary: "Coordinates with context role.",
            knownFactsAboutCounterpart: [fact],
            interactionPatterns: [pattern],
            relationshipBoundaries: [pattern]
          }
        ]
      }
    ],
    topicMemories: [
      {
        topicKey: "planning",
        normalizedTopic: "Planning",
        currentSummary: "Cares about concrete plans.",
        entries: [
          {
            entryId: "topic_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: ["source_doc_1"],
            summary: "Cares about concrete plans.",
            stanceOrPreference: [pattern],
            ongoingThreads: [pattern]
          }
        ]
      }
    ]
  };
}

// Finds a source speaker id by source-local label.
function findSpeakerId(sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>, label: string): string {
  const speaker = sourceSpeakers.find((item) => item.sourceSpeakerLabel === label);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${label}'.`);
  }

  return speaker.id;
}

// Verifies job exhaustion marks a running run and its unfinished steps failed exactly once.
async function expectMarkRunFailedTransitionsRunningRunAndSteps(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id
  });

  const failedRun = await profileBuildRepository.markProfileBuildRunFailed({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    failureCode: "WORKER_RETRYABLE_PROVIDER"
  });

  expect(failedRun?.status).toBe("failed");
  expect(failedRun?.resultSummary).toMatchObject({ failureCode: "WORKER_RETRYABLE_PROVIDER" });

  const steps = await pool.query<{ status: string }>(
    "SELECT status FROM profile_build_steps WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  expect(steps.rows.length).toBeGreaterThan(0);
  expect(steps.rows.every((row) => row.status !== "queued" && row.status !== "running")).toBe(true);
  expect(steps.rows.some((row) => row.status === "failed")).toBe(true);

  const secondAttempt = await profileBuildRepository.markProfileBuildRunFailed({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    failureCode: "WORKER_FINAL_VALIDATION"
  });
  const persisted = await pool.query<{ status: string; result_summary: { failureCode?: string } }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [started.run.id]
  );

  expect(secondAttempt).toBeUndefined();
  expect(persisted.rows[0]?.status).toBe("failed");
  expect(persisted.rows[0]?.result_summary.failureCode).toBe("WORKER_RETRYABLE_PROVIDER");
}

// Verifies mark-failed is a no-op guard for runs that already reached a terminal success status.
async function expectMarkRunFailedSkipsFinishedRuns(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await pool.query("UPDATE profile_build_runs SET status = 'completed' WHERE id = $1", [started.run.id]);

  const result = await profileBuildRepository.markProfileBuildRunFailed({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    failureCode: "WORKER_RETRYABLE_PROVIDER"
  });
  const persisted = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);

  expect(result).toBeUndefined();
  expect(persisted.rows[0]?.status).toBe("completed");
}

// B3: ensureSectionExtractionSteps creates exactly the five per-section steps in order and is idempotent
// (a second call adds no rows and never resets existing state).
async function expectEnsureSectionExtractionStepsIsIdempotent(): Promise<void> {
  const scope = await createRunningBuildScope();
  const first = await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const second = await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const persisted = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name LIKE 'extract_profile_patch:%'",
    [scope.profileBuildRunId]
  );

  expect(first.map((step) => step.stepName)).toEqual([
    "extract_profile_patch:role_profile",
    "extract_profile_patch:dialogue_style",
    "extract_profile_patch:decision_action",
    "extract_profile_patch:relationship_memory",
    "extract_profile_patch:topic_memory"
  ]);
  expect(first.every((step) => step.status === "queued")).toBe(true);
  expect(second).toHaveLength(5);
  expect(persisted.rows[0]?.count).toBe(5);
}

// B3: a per-section step transitions queued -> running through the shared markProfileBuildStepRunning.
async function expectSectionExtractionStepMarksRunning(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const running = await profileBuildRepository.markProfileBuildStepRunning({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    stepName: "extract_profile_patch:role_profile"
  });

  expect(running?.status).toBe("running");
  expect(running?.startedAt).toBeDefined();
}

// B3: recording a section result twice with the same seq keys is a replay no-op — one terminal step row
// (deterministic-id upsert) and no duplicate append-only tool-call rows (ON CONFLICT DO NOTHING).
async function expectRecordSectionResultReplayIsIdempotent(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const sectionResultInput = {
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "dialogue_style" as const,
    sectionStatus: "extracted" as const,
    observationCount: 2,
    warningCount: 0,
    toolCalls: [
      { seq: 1, toolName: "verify_section_candidates_dryrun", toolKind: "trace" as const, status: "succeeded" as const, outputSummary: { acceptedCount: 2 } },
      { seq: 2, toolName: "emit_profile_section_signals", toolKind: "extract" as const, status: "succeeded" as const, outputSummary: { signalCount: 2 } }
    ]
  };
  const first = await profileBuildRepository.recordProfileSectionExtractionResult(sectionResultInput);
  const second = await profileBuildRepository.recordProfileSectionExtractionResult(sectionResultInput);
  const stepRows = await pool.query<{ count: number; status: string }>(
    "SELECT count(*)::int AS count, max(status) AS status FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'extract_profile_patch:dialogue_style'",
    [scope.profileBuildRunId]
  );
  const toolCallRows = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1 AND idempotency_key LIKE 'profile-build:%:dialogue_style:%'",
    [scope.profileBuildRunId]
  );

  expect(first.step.status).toBe("succeeded");
  expect(second.step.status).toBe("succeeded");
  expect(first.workflowToolCalls).toHaveLength(2);
  expect(stepRows.rows[0]?.count).toBe(1);
  expect(stepRows.rows[0]?.status).toBe("succeeded");
  expect(toolCallRows.rows[0]?.count).toBe(2);
}

// B3: an optional per-section provider trace is tagged with the section and its step name inside the
// redacted request JSONB (no new column) so multi-call per-section traces stay attributable.
async function expectRecordSectionResultTagsProviderTrace(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const result = await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "role_profile",
    sectionStatus: "extracted",
    observationCount: 1,
    providerTrace: {
      providerSurfaceId: "profile.extract.section_signals.emit.v1",
      promptTemplateId: "prompt.profile.extract.section.v1",
      jsonSchemaId: "profileSectionExtractionEmit.v1",
      policyVersion: "policy.v1",
      requestHash: "hash_role_profile",
      redactedRequest: { messageCount: 3 },
      parseStatus: "parsed",
      redactedResponse: { signalCount: 1 }
    }
  });
  const traceRow = await pool.query<{ section: string; stepName: string }>(
    "SELECT redacted_request->>'section' AS section, redacted_request->>'stepName' AS \"stepName\" FROM provider_traces WHERE id = $1",
    [result.providerTrace?.id ?? ""]
  );

  expect(result.providerTrace).toBeDefined();
  expect(traceRow.rows[0]).toMatchObject({ section: "role_profile", stepName: "extract_profile_patch:role_profile" });
}

// B3: per-section verify persists candidate rows but does NOT write the aggregate verify step, and stores
// only redaction-safe rejected-pointer metadata (messageId + quote length/hash, never the raw quote).
async function expectVerifySectionCandidatesRejectionMetaIsRedacted(): Promise<void> {
  const scope = await createRunningBuildScope();
  const rejectedQuote = "phrase absent from every build-scope message";
  const result = await profileBuildRepository.verifyProfileSectionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "role_profile",
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "role_profile",
      claim: "Target has an out-of-scope claim.",
      messageId: "missing_message",
      quote: rejectedQuote
    })
  });
  const observation = await pool.query<{ scope: Record<string, unknown>; rejection_reason: string | null }>(
    "SELECT scope, rejection_reason FROM observation_records WHERE profile_build_run_id = $1",
    [scope.profileBuildRunId]
  );
  const aggregateStep = await profileBuildRepository.getProfileBuildStep({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    stepName: "verify_candidate_signals"
  });
  const observationScope = observation.rows[0]?.scope ?? {};
  const meta = (observationScope.rejectedPointerMeta ?? []) as Array<{ messageId: string; quoteLength: number; quoteHash: string }>;

  expect(result.rejectedCount).toBe(1);
  expect(observation.rows[0]?.rejection_reason).toBe("message_outside_build_scope");
  expect(meta).toHaveLength(1);
  expect(meta[0]).toMatchObject({ messageId: "missing_message", quoteLength: rejectedQuote.length });
  expect(meta[0]?.quoteHash).toMatch(/^[0-9a-f]{16}$/);
  expect(JSON.stringify(observationScope)).not.toContain(rejectedQuote);
  // The aggregate verify_candidate_signals step is written later, not by the per-section path.
  expect(aggregateStep?.status).toBe("queued");
}

// B3: a deterministically repaired pointer stamps pointerRepaired into the accepted evidence source_span.
async function expectVerifySectionCandidatesRecordsPointerRepaired(): Promise<void> {
  const scope = await createRunningBuildScope();
  const result = await profileBuildRepository.verifyProfileSectionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "role_profile",
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "role_profile",
      claim: "Target states a locatable fact with a mis-transcribed message id.",
      messageId: "missing_message",
      quote: "A sample"
    })
  });
  const evidence = await pool.query<{ repaired: boolean | null }>(
    `SELECT (er.source_span->>'pointerRepaired')::boolean AS repaired
       FROM evidence_refs er
       JOIN observation_records obs ON obs.evidence_ref_ids ? er.id
      WHERE obs.profile_build_run_id = $1`,
    [scope.profileBuildRunId]
  );

  expect(result.acceptedCount).toBe(1);
  expect(evidence.rows).toHaveLength(1);
  expect(evidence.rows[0]?.repaired).toBe(true);
}

// B3: the aggregate verify step is written once after sections are terminal, from durable DB stats.
async function expectMarkVerifyCandidateSignalsSucceededWritesAggregate(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.verifyProfileSectionCandidates({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "dialogue_style",
    signalSet: signalSetWithObservation({
      targetRoleHint: "Target",
      section: "dialogue_style",
      claim: "Target prefers concise samples.",
      messageId: "m1",
      quote: "A sample"
    })
  });
  const result = await profileBuildRepository.markVerifyCandidateSignalsSucceeded({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: { sectionStatuses: { dialogue_style: "extracted" } }
  });
  const step = await profileBuildRepository.getProfileBuildStep({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    stepName: "verify_candidate_signals"
  });

  expect(result.step).toMatchObject({ stepName: "verify_candidate_signals", status: "succeeded" });
  expect(result.workflowToolCall).toMatchObject({ toolName: "verify_candidate_signals", status: "succeeded" });
  expect(result.step.outputSummary).toMatchObject({ acceptedCount: 1, totalCount: 1, rejectedCount: 0 });
  expect(step?.status).toBe("succeeded");
}

// B3 decision table: role_profile ok + a failed non-core section -> completed_partial regardless of delta
// (also proves the migrated CHECK admits completed_partial), with sectionStatuses persisted.
async function expectFinalizeUpgradesToCompletedPartial(): Promise<void> {
  const scope = await createRunningBuildScope();
  const finalized = await profileBuildRepository.finalizeProfileBuildTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: { verifiedObservationCount: 1 },
    sectionStatuses: {
      role_profile: "extracted",
      dialogue_style: "failed_provider",
      decision_action: "empty_no_evidence"
    }
  });
  const persisted = await pool.query<{ status: string; result_summary: Record<string, unknown> }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [scope.profileBuildRunId]
  );

  expect(finalized.run.status).toBe("completed_partial");
  expect(persisted.rows[0]?.status).toBe("completed_partial");
  expect(persisted.rows[0]?.result_summary.sectionStatuses).toMatchObject({ dialogue_style: "failed_provider" });
}

// B3 decision table: all sections extracted/empty -> keep the save-set status (completed_no_delta here).
async function expectFinalizeKeepsCompletedNoDeltaWhenNoFailure(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.completeProfileBuildNoDelta({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    targetRoleId: scope.targetRoleId,
    reason: "no_delta_test",
    resultSummary: { reason: "no_delta_test" }
  });
  const finalized = await profileBuildRepository.finalizeProfileBuildTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: { verifiedObservationCount: 0 },
    sectionStatuses: { role_profile: "extracted", dialogue_style: "empty_no_evidence" }
  });
  const persisted = await pool.query<{ status: string; result_summary: Record<string, unknown> }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [scope.profileBuildRunId]
  );

  expect(finalized.run.status).toBe("completed_no_delta");
  expect(persisted.rows[0]?.status).toBe("completed_no_delta");
  expect(persisted.rows[0]?.result_summary.sectionStatuses).toMatchObject({ role_profile: "extracted" });
}

// B3 decision table: role_profile itself failed -> finalize defensively forces the run to failed.
async function expectFinalizeForcesFailedWhenRoleProfileFailed(): Promise<void> {
  const scope = await createRunningBuildScope();
  const finalized = await profileBuildRepository.finalizeProfileBuildTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: {},
    sectionStatuses: { role_profile: "failed_provider", dialogue_style: "extracted" }
  });
  const persisted = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [scope.profileBuildRunId]);

  expect(finalized.run.status).toBe("failed");
  expect(persisted.rows[0]?.status).toBe("failed");
}

// B4: the aggregate `extract_profile_patch` rollup step + tool call go terminal from durable section rows.
// role_profile succeeded -> succeeded; sectionStatuses mirror the recorded per-section rows; the summary is
// merged in; and a second call converges to the same terminal state (recompute-from-rows is idempotent).
async function expectSectionRollupCompletesFromDurableRows(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const recorded: Array<{ section: ProfileSection; status: "extracted" | "empty_no_evidence" }> = [
    { section: "role_profile", status: "extracted" },
    { section: "dialogue_style", status: "extracted" },
    { section: "decision_action", status: "empty_no_evidence" },
    { section: "relationship_memory", status: "empty_no_evidence" },
    { section: "topic_memory", status: "extracted" }
  ];
  for (const entry of recorded) {
    await profileBuildRepository.recordProfileSectionExtractionResult({
      workspaceId: scope.workspaceId,
      profileBuildRunId: scope.profileBuildRunId,
      section: entry.section,
      sectionStatus: entry.status,
      ...(entry.status === "empty_no_evidence" ? { noEvidenceReason: "No supporting evidence in build scope." } : { observationCount: 1 })
    });
  }
  const sectionStatuses = {
    role_profile: "extracted",
    dialogue_style: "extracted",
    decision_action: "empty_no_evidence",
    relationship_memory: "empty_no_evidence",
    topic_memory: "extracted"
  };
  const first = await profileBuildRepository.markSectionExtractionRollupCompleted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: { rollupSource: "fixed" }
  });
  const second = await profileBuildRepository.markSectionExtractionRollupCompleted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: { rollupSource: "fixed" }
  });
  const stepRows = await pool.query<{ count: number; status: string }>(
    "SELECT count(*)::int AS count, max(status) AS status FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'extract_profile_patch'",
    [scope.profileBuildRunId]
  );
  const toolCallRows = await pool.query<{ count: number; status: string }>(
    "SELECT count(*)::int AS count, max(status) AS status FROM workflow_tool_calls WHERE profile_build_run_id = $1 AND tool_name = 'extract_profile_patch'",
    [scope.profileBuildRunId]
  );

  expect(first.step).toMatchObject({ stepName: "extract_profile_patch", status: "succeeded" });
  expect(first.step.outputSummary).toMatchObject({ sectionStatuses, rollupSource: "fixed" });
  expect(first.workflowToolCall).toMatchObject({ toolName: "extract_profile_patch", status: "succeeded" });
  expect(first.workflowToolCall.outputSummary).toMatchObject({ sectionStatuses });
  expect(second.step.status).toBe("succeeded");
  expect(second.step.outputSummary).toMatchObject({ sectionStatuses });
  expect(stepRows.rows[0]).toMatchObject({ count: 1, status: "succeeded" });
  expect(toolCallRows.rows[0]).toMatchObject({ count: 1, status: "succeeded" });
}

// B4: the rollup fails when role_profile is failed_* even though a non-core section succeeded (role_profile
// is the core domain; its failure fails the whole run rollup).
async function expectSectionRollupFailsWhenRoleProfileFailed(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "role_profile",
    sectionStatus: "failed_provider",
    errorSummary: { failureCode: "provider_unavailable" }
  });
  await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "dialogue_style",
    sectionStatus: "extracted",
    observationCount: 1
  });
  const result = await profileBuildRepository.markSectionExtractionRollupCompleted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });

  expect(result.step.status).toBe("failed");
  expect(result.step.outputSummary).toMatchObject({ sectionStatuses: { role_profile: "failed_provider", dialogue_style: "extracted" } });
  expect(result.workflowToolCall.status).toBe("failed");
}

// B4: the section status map is partial — only recorded sections appear. Queued (unstarted) section steps
// have empty output_summary and are omitted, so a role_profile fail-fast returns a valid single-entry map.
async function expectSectionStatusMapIsPartialWhenOnlyRoleProfileRecorded(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "role_profile",
    sectionStatus: "failed_validation",
    errorSummary: { failureCode: "schema_invalid" }
  });
  const map = await profileBuildRepository.getProfileBuildSectionStatusMap({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });

  expect(map).toEqual({ role_profile: "failed_validation" });
}

// B6b: the Profile Preview status view reads the finalized result_summary.sectionStatuses snapshot plus each
// empty_no_evidence section step's worker-redacted noEvidenceReason. A run without finalized outcomes yields an
// empty view (no sectionStatuses/noEvidenceReasons) and an unknown run id yields an empty view without throwing.
async function expectSectionStatusViewReadsFinalizedStatusesAndReasons(): Promise<void> {
  const scope = await createRunningBuildScope();
  await profileBuildRepository.ensureSectionExtractionSteps({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "role_profile",
    sectionStatus: "extracted",
    observationCount: 1
  });
  await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    section: "dialogue_style",
    sectionStatus: "empty_no_evidence",
    noEvidenceReason: "No dialogue style evidence in build scope."
  });

  const beforeFinalize = await profileBuildRepository.getProfileBuildSectionStatusView({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });

  await profileBuildRepository.finalizeProfileBuildTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: {},
    sectionStatuses: {
      role_profile: "extracted",
      dialogue_style: "empty_no_evidence",
      decision_action: "failed_provider"
    }
  });

  const afterFinalize = await profileBuildRepository.getProfileBuildSectionStatusView({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId
  });
  const unknownRun = await profileBuildRepository.getProfileBuildSectionStatusView({
    workspaceId: scope.workspaceId,
    profileBuildRunId: "profile_build_run_missing"
  });

  // Before finalize, result_summary carries no sectionStatuses, so only the per-section reason is available.
  expect(beforeFinalize.sectionStatuses).toBeUndefined();
  expect(beforeFinalize.noEvidenceReasons).toEqual({ dialogue_style: "No dialogue style evidence in build scope." });
  expect(afterFinalize.sectionStatuses).toEqual({
    role_profile: "extracted",
    dialogue_style: "empty_no_evidence",
    decision_action: "failed_provider"
  });
  expect(afterFinalize.noEvidenceReasons).toEqual({ dialogue_style: "No dialogue style evidence in build scope." });
  expect(unknownRun).toEqual({});
}

// B4: retention cleanup skip writes a skipped step + tool call, is replay-safe (a second call returns the
// first skip unchanged, ignoring the new reason), and never downgrades a real successful cleanup to skipped.
async function expectMarkRetentionCleanupSkippedIsReplaySafeAndNeverDowngrades(): Promise<void> {
  const scope = await createRunningBuildScope();
  const first = await profileBuildRepository.markRetentionCleanupSkipped({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    reason: "failed_section_present"
  });
  const second = await profileBuildRepository.markRetentionCleanupSkipped({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    reason: "different_reason_should_be_ignored"
  });
  const skippedRows = await pool.query<{ count: number; status: string }>(
    "SELECT count(*)::int AS count, max(status) AS status FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'retention_cleanup'",
    [scope.profileBuildRunId]
  );

  expect(first.step).toMatchObject({ stepName: "retention_cleanup", status: "skipped" });
  expect(first.step.outputSummary).toMatchObject({ skipped: true, reason: "failed_section_present" });
  expect(first.workflowToolCall).toMatchObject({ toolName: "retention_cleanup", status: "skipped" });
  expect(second.step.status).toBe("skipped");
  expect(second.step.outputSummary).toMatchObject({ reason: "failed_section_present" });
  expect(skippedRows.rows[0]).toMatchObject({ count: 1, status: "skipped" });

  // A real successful cleanup on a completed run must not be downgraded by a later skip call.
  const readyScope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: readyScope.workspaceId,
    sourceDocumentIds: [readyScope.sourceDocumentId],
    targetRoleIds: [readyScope.targetRoleId],
    contextRoleIds: [readyScope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: readyScope.workspaceId, profileBuildRunId: started.run.id });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: readyScope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: readyScope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(readyScope.workspaceId, readyScope.targetRoleId, "commit_no_downgrade_1", readyScope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [readyScope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });
  await profileBuildRepository.cleanupSourceRetentionAfterMerge({
    workspaceId: readyScope.workspaceId,
    profileBuildRunId: started.run.id
  });
  const afterCleanup = await profileBuildRepository.markRetentionCleanupSkipped({
    workspaceId: readyScope.workspaceId,
    profileBuildRunId: started.run.id,
    reason: "should_not_downgrade"
  });

  expect(afterCleanup.step.status).toBe("succeeded");
  expect(afterCleanup.workflowToolCall.status).toBe("succeeded");
  expect(afterCleanup.step.outputSummary).not.toMatchObject({ skipped: true });
}

// B4: Architecture 06 §7 double-insurance reverse case — a completed run with a durable failed_* section
// cannot discard raw source; cleanupSourceRetentionAfterMerge throws PROFILE_BUILD_RUN_NOT_READY and the
// source document stays non-discarded with its storage pointer intact.
async function expectRetentionGuardBlocksDiscardWhenSectionFailed(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild({
    workspaceId: scope.workspaceId,
    sourceDocumentIds: [scope.sourceDocumentId],
    targetRoleIds: [scope.targetRoleId],
    contextRoleIds: [scope.contextRoleId],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });
  await profileBuildRepository.ensureSectionExtractionSteps({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });
  // A non-core section failed validation while role_profile still lets the run reach a completed state.
  await profileBuildRepository.recordProfileSectionExtractionResult({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    section: "topic_memory",
    sectionStatus: "failed_validation",
    errorSummary: { failureCode: "schema_invalid" }
  });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    targetRoleId: scope.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_retention_guard_1", scope.contextRoleId),
    sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
    profileChangeSummary: { changedSections: ["role_profile"] }
  });

  await expect(
    profileBuildRepository.cleanupSourceRetentionAfterMerge({
      workspaceId: scope.workspaceId,
      profileBuildRunId: started.run.id
    })
  ).rejects.toMatchObject({ code: "PROFILE_BUILD_RUN_NOT_READY" } satisfies Partial<ProfileBuildRepositoryError>);

  const source = await pool.query<{ lifecycleStatus: string; storageUri: string | null }>(
    `SELECT lifecycle_status AS "lifecycleStatus", storage_uri AS "storageUri"
     FROM source_documents
     WHERE workspace_id = $1 AND id = $2`,
    [scope.workspaceId, scope.sourceDocumentId]
  );

  expect(source.rows[0]?.lifecycleStatus).not.toBe("discarded");
  expect(source.rows[0]?.storageUri).not.toBeNull();
}

// Task 086: replaces the heartbeat table with one fresh profile-build worker heartbeat. Manipulating the
// shared liveness table is data preparation (the worker process is out of scope for repository tests),
// not a mock.
async function seedFreshProfileBuildHeartbeat(): Promise<void> {
  await pool.query("DELETE FROM worker_heartbeats");
  await pool.query(
    `INSERT INTO worker_heartbeats (id, worker_name, queues) VALUES ($1, 'test-profile-build-worker', '["profile-build"]'::jsonb)`,
    [`heartbeat_${randomUUID()}`]
  );
}

// Task 086: clears every heartbeat so the queued watchdog sees no fresh worker for the profile-build queue.
async function clearWorkerHeartbeats(): Promise<void> {
  await pool.query("DELETE FROM worker_heartbeats");
}

// Task 086 Q1: an undelivered (pending outbox) queued run past the timeout is failed WORKER_UNAVAILABLE,
// its outbox is terminated failed_final in the same transaction (no worker-restart replay), and its
// queued/running steps take the markProfileBuildRunFailed shape. Time is driven by rewriting created_at.
async function expectExpireFailsUndeliveredQueuedRun(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await pool.query("UPDATE profile_build_runs SET created_at = now() - interval '5 minutes' WHERE id = $1", [started.run.id]);

  const expired = await profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs: 120_000, heartbeatFreshnessMs: 45_000 });

  expect(expired.find((entry) => entry.id === started.run.id)).toMatchObject({
    workspaceId: scope.workspaceId,
    previousStatus: "queued",
    failureCode: "WORKER_UNAVAILABLE"
  });
  const run = await pool.query<{ status: string; result_summary: { failureCode?: string } }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [started.run.id]
  );
  expect(run.rows[0]?.status).toBe("failed");
  expect(run.rows[0]?.result_summary.failureCode).toBe("WORKER_UNAVAILABLE");
  const outbox = await pool.query<{ status: string }>("SELECT status FROM queue_outbox WHERE id = $1", [started.outbox.id]);
  expect(outbox.rows[0]?.status).toBe("failed_final");
  const steps = await pool.query<{ status: string }>("SELECT status FROM profile_build_steps WHERE profile_build_run_id = $1", [started.run.id]);
  expect(steps.rows.length).toBeGreaterThan(0);
  expect(steps.rows.every((row) => row.status !== "queued" && row.status !== "running")).toBe(true);
  expect(steps.rows.some((row) => row.status === "failed")).toBe(true);
}

// Task 086 Q1 counter-example: a delivered (outbox sent) queued run covered by a fresh heartbeat is a
// legitimate cross-workspace backlog and is left untouched (backlog false-positive guard).
async function expectExpireLeavesBackloggedQueuedRunUntouched(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await pool.query("UPDATE profile_build_runs SET created_at = now() - interval '5 minutes' WHERE id = $1", [started.run.id]);
  await pool.query("UPDATE queue_outbox SET status = 'sent' WHERE id = $1", [started.outbox.id]);
  await seedFreshProfileBuildHeartbeat();

  const expired = await profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs: 120_000, heartbeatFreshnessMs: 45_000 });

  expect(expired.find((entry) => entry.id === started.run.id)).toBeUndefined();
  const run = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [started.run.id]);
  expect(run.rows[0]?.status).toBe("queued");
  const outbox = await pool.query<{ status: string }>("SELECT status FROM queue_outbox WHERE id = $1", [started.outbox.id]);
  expect(outbox.rows[0]?.status).toBe("sent");
}

// Task 086 Q2: a delivered queued run with no fresh worker heartbeat (worker vanished before consuming the
// job) is failed WORKER_UNAVAILABLE; its already-sent outbox row is left untouched.
async function expectExpireFailsDeliveredQueuedRunWithoutHeartbeat(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await pool.query("UPDATE profile_build_runs SET created_at = now() - interval '5 minutes' WHERE id = $1", [started.run.id]);
  await pool.query("UPDATE queue_outbox SET status = 'sent' WHERE id = $1", [started.outbox.id]);
  await clearWorkerHeartbeats();

  const expired = await profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs: 120_000, heartbeatFreshnessMs: 45_000 });

  expect(expired.find((entry) => entry.id === started.run.id)).toMatchObject({ previousStatus: "queued", failureCode: "WORKER_UNAVAILABLE" });
  const run = await pool.query<{ status: string; result_summary: { failureCode?: string } }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [started.run.id]
  );
  expect(run.rows[0]?.status).toBe("failed");
  expect(run.rows[0]?.result_summary.failureCode).toBe("WORKER_UNAVAILABLE");
  const outbox = await pool.query<{ status: string }>("SELECT status FROM queue_outbox WHERE id = $1", [started.outbox.id]);
  expect(outbox.rows[0]?.status).toBe("sent");
}

// Task 086 lease sweep: a running run whose lease expired is reclaimed failed RUN_LEASE_EXPIRED with its
// unfinished steps failed. Lease expiry is driven by rewriting lease_expires_at into the past.
async function expectExpireReclaimsExpiredLeaseRunningRun(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query("UPDATE profile_build_runs SET lease_expires_at = now() - interval '1 minute' WHERE id = $1", [scope.profileBuildRunId]);

  const expired = await profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs: 120_000, heartbeatFreshnessMs: 45_000 });

  expect(expired.find((entry) => entry.id === scope.profileBuildRunId)).toMatchObject({
    previousStatus: "running",
    failureCode: "RUN_LEASE_EXPIRED"
  });
  const run = await pool.query<{ status: string; result_summary: { failureCode?: string } }>(
    "SELECT status, result_summary FROM profile_build_runs WHERE id = $1",
    [scope.profileBuildRunId]
  );
  expect(run.rows[0]?.status).toBe("failed");
  expect(run.rows[0]?.result_summary.failureCode).toBe("RUN_LEASE_EXPIRED");
  const steps = await pool.query<{ status: string }>("SELECT status FROM profile_build_steps WHERE profile_build_run_id = $1", [scope.profileBuildRunId]);
  expect(steps.rows.every((row) => row.status !== "queued" && row.status !== "running")).toBe(true);
}

// Task 086 lease sweep fallback: a legacy NULL-lease running run past legacyRunningTimeoutMs is reclaimed.
async function expectExpireReclaimsLegacyNullLeaseRunningRun(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query("UPDATE profile_build_runs SET lease_expires_at = NULL, updated_at = now() - interval '40 minutes' WHERE id = $1", [
    scope.profileBuildRunId
  ]);

  const expired = await profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs: 120_000, heartbeatFreshnessMs: 45_000 });

  expect(expired.find((entry) => entry.id === scope.profileBuildRunId)).toMatchObject({
    previousStatus: "running",
    failureCode: "RUN_LEASE_EXPIRED"
  });
  const run = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [scope.profileBuildRunId]);
  expect(run.rows[0]?.status).toBe("failed");
}

// Task 086 lease sweep: a running run with a fresh lease (stamped now()+180s by markProfileBuildStarted)
// is left running.
async function expectExpireLeavesFreshLeaseRunningRunUntouched(): Promise<void> {
  const scope = await createRunningBuildScope();

  const expired = await profileBuildRepository.expireStalledProfileBuildRuns({ queuedTimeoutMs: 120_000, heartbeatFreshnessMs: 45_000 });

  expect(expired.find((entry) => entry.id === scope.profileBuildRunId)).toBeUndefined();
  const run = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [scope.profileBuildRunId]);
  expect(run.rows[0]?.status).toBe("running");
}

// Task 086 renewProfileBuildRunLease: a still-running run is renewed and its lease advances into the
// future; once the run leaves running the renew reports "lost".
async function expectRenewLeaseRenewsRunningThenLosesAfterFail(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query("UPDATE profile_build_runs SET lease_expires_at = now() - interval '1 minute' WHERE id = $1", [scope.profileBuildRunId]);

  const renewed = await profileBuildRepository.renewProfileBuildRunLease({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    leaseTtlMs: 180_000,
    leaseOwner: "test-worker:1"
  });
  const afterRenew = await pool.query<{ ahead: boolean; owner: string | null }>(
    "SELECT lease_expires_at > now() AS ahead, lease_owner AS owner FROM profile_build_runs WHERE id = $1",
    [scope.profileBuildRunId]
  );

  expect(renewed).toBe("renewed");
  expect(afterRenew.rows[0]?.ahead).toBe(true);
  expect(afterRenew.rows[0]?.owner).toBe("test-worker:1");

  await pool.query("UPDATE profile_build_runs SET status = 'failed' WHERE id = $1", [scope.profileBuildRunId]);
  const lost = await profileBuildRepository.renewProfileBuildRunLease({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    leaseTtlMs: 180_000,
    leaseOwner: "test-worker:1"
  });
  expect(lost).toBe("lost");
}

// Task 086 terminal-skip: markProfileBuildStarted against an already-failed run (stale Redis job replay)
// writes no started step or skeleton toolcall and returns alreadyTerminal.
async function expectMarkStartedSkipsTerminalRun(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await pool.query("UPDATE profile_build_runs SET status = 'failed' WHERE id = $1", [started.run.id]);

  const result = await profileBuildRepository.markProfileBuildStarted({
    workspaceId: scope.workspaceId,
    profileBuildRunId: started.run.id,
    leaseTtlMs: 180_000,
    leaseOwner: "test-worker:1"
  });

  expect(result.alreadyTerminal).toBe(true);
  expect(result.run.status).toBe("failed");
  expect(result.steps).toHaveLength(0);
  expect(result.workflowToolCalls).toHaveLength(0);
  const toolCallCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM workflow_tool_calls WHERE profile_build_run_id = $1",
    [started.run.id]
  );
  const startStepCount = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM profile_build_steps WHERE profile_build_run_id = $1 AND step_name = 'start_profile_build'",
    [started.run.id]
  );
  expect(toolCallCount.rows[0]?.count).toBe(0);
  expect(startStepCount.rows[0]?.count).toBe(0);
}

// Task 086 terminal-write guard: savePersonaVersion against a reclaimed-failed run throws
// PROFILE_BUILD_RUN_ALREADY_TERMINAL and the whole transaction rolls back (no version commit is written).
async function expectSaveVersionRejectsTerminalRun(): Promise<void> {
  const scope = await createReadyBuildScope();
  const started = await profileBuildRepository.startProfileBuild(readyBuildStartInput(scope));
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: scope.workspaceId, profileBuildRunId: started.run.id });
  await pool.query("UPDATE profile_build_runs SET status = 'failed' WHERE id = $1", [started.run.id]);
  const before = await countVersionRows(scope.workspaceId, scope.targetRoleId, started.run.id);

  await expect(
    profileBuildRepository.savePersonaVersion({
      workspaceId: scope.workspaceId,
      profileBuildRunId: started.run.id,
      targetRoleId: scope.targetRoleId,
      documentVersion: personaDocumentVersion,
      personaDocument: validPersonaDocumentFor(scope.workspaceId, scope.targetRoleId, "commit_terminal_guard_1", scope.contextRoleId),
      sourceManifest: { profileBuildRunId: started.run.id, sourceDocumentIds: [scope.sourceDocumentId] },
      profileChangeSummary: { changedSections: ["role_profile"] }
    })
  ).rejects.toMatchObject({ code: "PROFILE_BUILD_RUN_ALREADY_TERMINAL" } satisfies Partial<ProfileBuildRepositoryError>);

  const after = await countVersionRows(scope.workspaceId, scope.targetRoleId, started.run.id);
  expect(after.commits).toBe(before.commits);
  expect(after.commits).toBe(0);
}

// Task 086 terminal-write guard: finalizeProfileBuildTrace against a reclaimed-failed run throws.
async function expectFinalizeRejectsTerminalRun(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query("UPDATE profile_build_runs SET status = 'failed' WHERE id = $1", [scope.profileBuildRunId]);

  await expect(
    profileBuildRepository.finalizeProfileBuildTrace({
      workspaceId: scope.workspaceId,
      profileBuildRunId: scope.profileBuildRunId,
      summary: { verifiedObservationCount: 0 }
    })
  ).rejects.toMatchObject({ code: "PROFILE_BUILD_RUN_ALREADY_TERMINAL" } satisfies Partial<ProfileBuildRepositoryError>);
}

// Task 086 guard regression: the completed -> completed_partial finalize upgrade path stays open (the
// guard excludes only failed/cancelled).
async function expectFinalizeUpgradesCompletedToCompletedPartial(): Promise<void> {
  const scope = await createRunningBuildScope();
  await pool.query("UPDATE profile_build_runs SET status = 'completed' WHERE id = $1", [scope.profileBuildRunId]);

  const finalized = await profileBuildRepository.finalizeProfileBuildTrace({
    workspaceId: scope.workspaceId,
    profileBuildRunId: scope.profileBuildRunId,
    summary: { verifiedObservationCount: 1 },
    sectionStatuses: { role_profile: "extracted", dialogue_style: "failed_provider" }
  });

  expect(finalized.run.status).toBe("completed_partial");
  const run = await pool.query<{ status: string }>("SELECT status FROM profile_build_runs WHERE id = $1", [scope.profileBuildRunId]);
  expect(run.rows[0]?.status).toBe("completed_partial");
}

test("starts queued build runs with initial steps and outbox intent", expectStartBuildCreatesRunStepsAndOutbox);
test("rejects build start when speaker bindings are incomplete", expectStartBuildRejectsIncompleteBindings);
test("rejects a second build start while one is queued/running for the workspace", expectStartBuildRejectsSecondInFlightRun);
test("reopens build start after the in-flight run completes", () => expectStartBuildRecoversAfterTerminalState("completed"));
test("reopens build start after the in-flight run fails", () => expectStartBuildRecoversAfterTerminalState("failed"));
test("reopens build start after the in-flight run is cancelled", () => expectStartBuildRecoversAfterTerminalState("cancelled"));
test("resolves concurrent build starts to a single in-flight run", expectConcurrentStartsResolveToSingleFlight);
test("bootstrap partial unique index rejects a second in-flight run row", expectSingleFlightIndexRejectsSecondInFlightInsert);
test("marks profile build started idempotently", expectMarkStartedIsIdempotent);
test("marks a queued step running with an honest startedAt", expectMarkStepRunningSetsHonestStartedAt);
test("running-mark is a no-op once a step is already running", expectMarkStepRunningIsNoOpOnceRunning);
test("running-mark never resets a step that already finished", expectMarkStepRunningIsNoOpOnceTerminal);
test("prepares extraction input from running build context", expectPrepareExtractionInputReadsCanonicalContext);
test("records parsed extraction provider trace without product memory writes", expectRecordExtractionTraceWritesTraceOnly);
test("records rejected extraction provider trace without product memory writes", expectRejectedExtractionTraceWritesNoMemory);
test("verifier accepts exact quote and writes candidate rows", expectVerifierAcceptsExactQuote);
test("verifier rejects quote mismatch", expectVerifierRejectsQuoteMismatch);
test("verifier rejects message outside build scope", expectVerifierRejectsMessageOutsideBuildScope);
test("verifier repairs uniquely locatable message id", expectVerifierRepairsUniquelyLocatableMessageId);
test("verifier accepts qualified message ids across colliding multi-source ids", expectVerifierAcceptsQualifiedMessageIdAcrossSources);
test("verifier rejects ambiguous bare message ids in multi-source builds", expectVerifierRejectsAmbiguousBareMessageIdAcrossSources);
test("verifier rejects other role evidence", expectVerifierRejectsOtherRoleEvidence);
test("verifier rejects unbound speaker", expectVerifierRejectsUnboundSpeaker);
test("verifier accepts context only as relationship counterpart", expectVerifierAcceptsContextCounterpartOnlyForRelationshipMemory);
test("merge input includes context counterpart candidates", expectMergeInputIncludesContextCounterpartCandidates);
test("merge input includes target counterpart candidates", expectMergeInputIncludesTargetCounterpartCandidates);
test("verifier rejects unsupported numeric claims", expectVerifierRejectsUnsupportedNumericClaim);
test("verifier dedupes duplicate candidates", expectVerifierDedupesDuplicateCandidates);
test("saves changed PersonaDocument version transactionally", expectSavePersonaVersionCreatesCommitDocumentAndHead);
test("renders NL memory-note blocks with two-tier tone and counterpart view lines", expectSavePersonaVersionRendersNlMemoryNotes);
test("completes no-delta for duplicate PersonaDocument hashes", expectSavePersonaVersionDuplicateHashCompletesNoDelta);
test("defers the run terminal status when finalizeRunStatus is false and finalizes idempotently", expectSaveVersionWithoutFinalizeDefersTerminalStatus);
test("keeps a double-target run running until the aggregate finalize", expectDoubleTargetStaysRunningUntilAggregateFinalize);
test("rejects finalizeProfileBuildRunCompleted for a run reclaimed terminal", expectFinalizeRunCompletedRejectsTerminalRun);
test("rejects context-role PersonaDocument save without partial rows", expectSavePersonaVersionRejectsContextRoleWithoutPartialRows);
test("restores existing PersonaHead without creating versions", expectRestorePersonaHeadMovesHeadWithoutNewCommit);
test("cleans up discard retention without deleting PersonaDocuments", expectRetentionCleanupDiscardsSourceWithoutDeletingDocuments);
test("rejects build start for source discarded by retention cleanup", expectStartBuildRejectsDiscardedSource);
test("marks running build run failed once with redacted failure summary", expectMarkRunFailedTransitionsRunningRunAndSteps);
test("mark run failed never touches runs that already finished", expectMarkRunFailedSkipsFinishedRuns);
test("ensures per-section extraction steps idempotently", expectEnsureSectionExtractionStepsIsIdempotent);
test("marks a per-section extraction step running", expectSectionExtractionStepMarksRunning);
test("records a per-section extraction result idempotently on replay", expectRecordSectionResultReplayIsIdempotent);
test("tags a per-section provider trace with its section", expectRecordSectionResultTagsProviderTrace);
test("per-section verify records redaction-safe rejected-pointer metadata without the aggregate step", expectVerifySectionCandidatesRejectionMetaIsRedacted);
test("per-section verify stamps pointerRepaired into repaired evidence source_span", expectVerifySectionCandidatesRecordsPointerRepaired);
test("marks the aggregate verify step succeeded from durable stats", expectMarkVerifyCandidateSignalsSucceededWritesAggregate);
test("finalize upgrades to completed_partial for a failed non-core section", expectFinalizeUpgradesToCompletedPartial);
test("finalize keeps completed_no_delta when every section succeeded", expectFinalizeKeepsCompletedNoDeltaWhenNoFailure);
test("finalize forces failed when role_profile failed", expectFinalizeForcesFailedWhenRoleProfileFailed);
test("marks the aggregate extraction rollup terminal from durable section rows and converges on replay", expectSectionRollupCompletesFromDurableRows);
test("fails the aggregate extraction rollup when role_profile failed", expectSectionRollupFailsWhenRoleProfileFailed);
test("returns a partial section status map when only role_profile is recorded", expectSectionStatusMapIsPartialWhenOnlyRoleProfileRecorded);
test("reads the preview section status view from finalized statuses and per-section reasons", expectSectionStatusViewReadsFinalizedStatusesAndReasons);
test("marks retention cleanup skipped replay-safely and never downgrades a successful cleanup", expectMarkRetentionCleanupSkippedIsReplaySafeAndNeverDowngrades);
test("blocks retention discard when a section failed even for a completed run", expectRetentionGuardBlocksDiscardWhenSectionFailed);
test("expires an undelivered queued run and terminates its outbox (Q1)", expectExpireFailsUndeliveredQueuedRun);
test("leaves a delivered backlogged queued run with a fresh heartbeat untouched (Q1 counter-example)", expectExpireLeavesBackloggedQueuedRunUntouched);
test("expires a delivered queued run with no fresh heartbeat (Q2)", expectExpireFailsDeliveredQueuedRunWithoutHeartbeat);
test("reclaims a running run whose lease expired", expectExpireReclaimsExpiredLeaseRunningRun);
test("reclaims a legacy null-lease running run past the fallback timeout", expectExpireReclaimsLegacyNullLeaseRunningRun);
test("leaves a running run with a fresh lease untouched", expectExpireLeavesFreshLeaseRunningRunUntouched);
test("renews a running run lease then loses it after the run leaves running", expectRenewLeaseRenewsRunningThenLosesAfterFail);
test("skips marking a terminal run started without writing steps or toolcalls", expectMarkStartedSkipsTerminalRun);
test("rejects savePersonaVersion for a run reclaimed terminal and rolls back", expectSaveVersionRejectsTerminalRun);
test("rejects finalizeProfileBuildTrace for a run reclaimed terminal", expectFinalizeRejectsTerminalRun);
test("keeps the completed to completed_partial finalize upgrade path open", expectFinalizeUpgradesCompletedToCompletedPartial);
