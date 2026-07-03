// Profile build repository tests for queued runs, outbox intent, and worker skeleton idempotency.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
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
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Incomplete Build Workspace" });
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
      quote: "A sample"
    })
  });
  const row = await readSingleObservation(scope.profileBuildRunId);

  expect(row).toMatchObject({ validation_status: "rejected", rejection_reason: "message_outside_build_scope" });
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
    documentVersion: "persona-document.v1",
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
    documentVersion: "persona-document.v1",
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
    documentVersion: "persona-document.v1",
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
      documentVersion: "persona-document.v1",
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
    documentVersion: "persona-document.v1",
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
    documentVersion: "persona-document.v1",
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
    documentVersion: "persona-document.v1",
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
    documentVersion: "persona-document.v1",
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
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Two Source WS" });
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
    await roleRepository.commitSourceSpeakerBindings({
      workspaceId: workspace.id,
      sourceDocumentId,
      decisions: [
        { sourceSpeakerId: findSpeakerId(speakers, "Speaker A"), decision: "bind_existing_target", roleId: targetRole.id },
        { sourceSpeakerId: findSpeakerId(speakers, "Speaker B"), decision: "bind_existing_context", roleId: contextRole.id },
        { sourceSpeakerId: findSpeakerId(speakers, "Speaker C"), decision: "other" }
      ]
    });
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
  const workspace = await workspaceRepository.createWorkspace({ displayName: "Ready Build Workspace" });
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
  await roleRepository.commitSourceSpeakerBindings({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    decisions: [
      { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker A"), decision: "bind_existing_target", roleId: targetRole.id },
      { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker B"), decision: "bind_existing_context", roleId: contextRole.id },
      { sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker C"), decision: "other" }
    ]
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
      summary: "Evidence-oriented.",
      goalPatterns: [pattern],
      tradeoffPatterns: [pattern],
      riskAndEvidencePatterns: [pattern]
    },
    relationshipMemories: [
      {
        counterpartRoleId: contextRoleId,
        summary: "Coordinates with context role.",
        knownFactsAboutCounterpart: [fact],
        interactionPatterns: [pattern],
        relationshipBoundaries: [pattern]
      }
    ],
    topicMemories: [
      {
        topicKey: "planning",
        normalizedTopic: "Planning",
        summary: "Cares about concrete plans.",
        stanceOrPreference: [pattern],
        ongoingThreads: [pattern]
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

test("starts queued build runs with initial steps and outbox intent", expectStartBuildCreatesRunStepsAndOutbox);
test("rejects build start when speaker bindings are incomplete", expectStartBuildRejectsIncompleteBindings);
test("marks profile build started idempotently", expectMarkStartedIsIdempotent);
test("prepares extraction input from running build context", expectPrepareExtractionInputReadsCanonicalContext);
test("records parsed extraction provider trace without product memory writes", expectRecordExtractionTraceWritesTraceOnly);
test("records rejected extraction provider trace without product memory writes", expectRejectedExtractionTraceWritesNoMemory);
test("verifier accepts exact quote and writes candidate rows", expectVerifierAcceptsExactQuote);
test("verifier rejects quote mismatch", expectVerifierRejectsQuoteMismatch);
test("verifier rejects message outside build scope", expectVerifierRejectsMessageOutsideBuildScope);
test("verifier accepts qualified message ids across colliding multi-source ids", expectVerifierAcceptsQualifiedMessageIdAcrossSources);
test("verifier rejects ambiguous bare message ids in multi-source builds", expectVerifierRejectsAmbiguousBareMessageIdAcrossSources);
test("verifier rejects other role evidence", expectVerifierRejectsOtherRoleEvidence);
test("verifier rejects unbound speaker", expectVerifierRejectsUnboundSpeaker);
test("verifier accepts context only as relationship counterpart", expectVerifierAcceptsContextCounterpartOnlyForRelationshipMemory);
test("verifier rejects unsupported numeric claims", expectVerifierRejectsUnsupportedNumericClaim);
test("verifier dedupes duplicate candidates", expectVerifierDedupesDuplicateCandidates);
test("saves changed PersonaDocument version transactionally", expectSavePersonaVersionCreatesCommitDocumentAndHead);
test("completes no-delta for duplicate PersonaDocument hashes", expectSavePersonaVersionDuplicateHashCompletesNoDelta);
test("rejects context-role PersonaDocument save without partial rows", expectSavePersonaVersionRejectsContextRoleWithoutPartialRows);
test("restores existing PersonaHead without creating versions", expectRestorePersonaHeadMovesHeadWithoutNewCommit);
test("cleans up discard retention without deleting PersonaDocuments", expectRetentionCleanupDiscardsSourceWithoutDeletingDocuments);
test("rejects build start for source discarded by retention cleanup", expectStartBuildRejectsDiscardedSource);
test("marks running build run failed once with redacted failure summary", expectMarkRunFailedTransitionsRunningRunAndSteps);
test("mark run failed never touches runs that already finished", expectMarkRunFailedSkipsFinishedRuns);
