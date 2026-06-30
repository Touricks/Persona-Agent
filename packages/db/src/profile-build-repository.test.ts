// Profile build repository tests for queued runs, outbox intent, and worker skeleton idempotency.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { ProfileBuildRepository, ProfileBuildRepositoryError } from "./profile-build-repository";
import { RoleRepository } from "./role-repository";
import { SourceImportRepository } from "./source-import-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_profile_build_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const sourceRepository = new SourceImportRepository(pool);
const roleRepository = new RoleRepository(pool);
const profileBuildRepository = new ProfileBuildRepository(pool);

interface ReadyBuildScope {
  workspaceId: string;
  sourceDocumentId: string;
  targetRoleId: string;
  contextRoleId: string;
  otherRoleId: string;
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
    otherRoleIds: [scope.otherRoleId],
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
    otherRoleIds: [scope.otherRoleId]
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
  const workspace = await sourceRepository.createWorkspace({ displayName: "Incomplete Build Workspace" });
  const source = await createImportedSource(workspace.id);
  const role = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Target",
    aliases: [],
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
    otherRoleIds: [scope.otherRoleId],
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
  expect(first.workflowToolCalls).toHaveLength(7);
  expect(second.workflowToolCalls).toHaveLength(7);
  expect(toolCallCount.rows[0]?.count).toBe(7);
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
    otherRoleIds: [scope.otherRoleId],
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
    otherRoleIds: [scope.otherRoleId],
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
    otherRoleIds: [scope.otherRoleId],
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

// Creates a source, roles, and confirmed bindings ready for profile build.
async function createReadyBuildScope(): Promise<ReadyBuildScope> {
  const workspace = await sourceRepository.createWorkspace({ displayName: "Ready Build Workspace" });
  const source = await createImportedSource(workspace.id);
  const sourceSpeakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Target",
    aliases: ["Speaker A"],
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Context",
    aliases: ["Speaker B"],
    profileClass: "context"
  });
  const otherRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: "Other",
    aliases: ["Speaker C"],
    profileClass: "other"
  });

  await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker A"),
    action: "bind_existing",
    workspaceRoleId: targetRole.id
  });
  await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker B"),
    action: "bind_existing",
    workspaceRoleId: contextRole.id
  });
  await roleRepository.confirmSourceSpeakerBinding({
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    sourceSpeakerId: findSpeakerId(sourceSpeakers, "Speaker C"),
    action: "bind_existing",
    workspaceRoleId: otherRole.id
  });

  return {
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    targetRoleId: targetRole.id,
    contextRoleId: contextRole.id,
    otherRoleId: otherRole.id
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

// Finds a source speaker id by source-local label.
function findSpeakerId(sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>, label: string): string {
  const speaker = sourceSpeakers.find((item) => item.sourceSpeakerLabel === label);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${label}'.`);
  }

  return speaker.id;
}

test("starts queued build runs with initial steps and outbox intent", expectStartBuildCreatesRunStepsAndOutbox);
test("rejects build start when speaker bindings are incomplete", expectStartBuildRejectsIncompleteBindings);
test("marks profile build started idempotently", expectMarkStartedIsIdempotent);
test("prepares extraction input from running build context", expectPrepareExtractionInputReadsCanonicalContext);
test("records parsed extraction provider trace without product memory writes", expectRecordExtractionTraceWritesTraceOnly);
test("records rejected extraction provider trace without product memory writes", expectRejectedExtractionTraceWritesNoMemory);
