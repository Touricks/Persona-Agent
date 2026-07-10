// Trace Console repository tests for read-only data-backed audit views.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { personaChatMessageText } from "@persona-memory/contracts";
import { PersonaChatTraceRepository } from "./persona-chat-trace-repository";
import { ProfileBuildRepository } from "./profile-build-repository";
import { RoleRepository } from "./role-repository";
import { SourceImportRepository } from "./source-import-repository";
import { TraceConsoleRepository, TraceConsoleRepositoryError } from "./trace-console-repository";
import { WorkspaceRepository } from "./workspace-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_trace_console_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const sourceRepository = new SourceImportRepository(pool);
const roleRepository = new RoleRepository(pool);
const profileBuildRepository = new ProfileBuildRepository(pool);
const chatRepository = new PersonaChatTraceRepository(pool);
const traceRepository = new TraceConsoleRepository(pool);
const workspaceRepository = new WorkspaceRepository(pool);

interface TraceConsoleFixture {
  workspaceId: string;
  sourceDocumentId: string;
  targetRoleId: string;
  profileBuildRunId: string;
  chatSessionId: string;
  userMessageId: string;
}

// Opens an isolated schema for Trace Console repository integration tests.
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

test("reads workspace trace overview from persisted tables", async () => {
  const fixture = await createTraceConsoleFixture();
  const overview = await traceRepository.getWorkspaceTraceOverview({ workspaceId: fixture.workspaceId });

  expect(overview.imports).toContainEqual(expect.objectContaining({ sourceDocumentId: fixture.sourceDocumentId }));
  expect(overview.profileBuilds).toContainEqual(expect.objectContaining({ profileBuildRunId: fixture.profileBuildRunId }));
  expect(overview.chatSessions).toContainEqual(expect.objectContaining({ sessionId: fixture.chatSessionId, traceCount: 2 }));
  expect(overview.queueOutbox.length).toBeGreaterThan(0);
  expect(overview.issues).toContainEqual(expect.objectContaining({ traceScope: "profile_build", scopeId: fixture.profileBuildRunId }));
});

test("maps durable worker run statuses for Trace Console overview", async () => {
  const fixture = await createTraceConsoleFixture();
  await insertTraceWorkerRunStatuses(fixture.workspaceId, ["started", "succeeded", "retryable_failed", "final_failed", "cancelled"]);
  const overview = await traceRepository.getWorkspaceTraceOverview({ workspaceId: fixture.workspaceId });

  expect(overview.workerRuns.map((run) => run.status)).toEqual(
    expect.arrayContaining(["running", "succeeded", "failed_retryable", "failed_final", "cancelled"])
  );
});

test("reads profile build detail with steps tool calls and provider traces", async () => {
  const fixture = await createTraceConsoleFixture();
  const detail = await traceRepository.getProfileBuildTrace({
    workspaceId: fixture.workspaceId,
    profileBuildRunId: fixture.profileBuildRunId
  });

  expect(detail.run.id).toBe(fixture.profileBuildRunId);
  expect(detail.steps.map((step) => step.stepName)).toContain("extract_profile_patch");
  expect(detail.workflowToolCalls.map((toolCall) => toolCall.toolName)).toContain("extract_profile_patch");
  expect(detail.providerTraces.map((trace) => trace.parseStatus)).toContain("parsed");
  expect(detail.issues).toContainEqual(expect.objectContaining({ scopeId: fixture.profileBuildRunId }));
});

test("profile build detail scopes version commits and head movements to the selected run", async () => {
  const fixture = await createTraceConsoleFixture();
  // Profile Build is workspace single-flight, so the selected (fixture) run must reach a terminal
  // state before a second run can start. The assertion scopes commits/head movements by run id, so
  // the save order is immaterial: finalize the selected run, then create and save the other run.
  const currentSave = await profileBuildRepository.savePersonaVersion({
    workspaceId: fixture.workspaceId,
    profileBuildRunId: fixture.profileBuildRunId,
    targetRoleId: fixture.targetRoleId,
    documentVersion: "persona-document.v10",
    personaDocument: buildTracePersonaDocument(fixture.workspaceId, fixture.targetRoleId, "persona_commit_current", "Current run fact."),
    sourceManifest: { profileBuildRunId: fixture.profileBuildRunId, sourceDocumentIds: [fixture.sourceDocumentId] },
    profileChangeSummary: { profileBuildRunId: fixture.profileBuildRunId, changedSections: ["role_profile"] }
  });
  const otherRun = await profileBuildRepository.startProfileBuild({
    workspaceId: fixture.workspaceId,
    sourceDocumentIds: [fixture.sourceDocumentId],
    targetRoleIds: [fixture.targetRoleId],
    contextRoleIds: [],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.savePersonaVersion({
    workspaceId: fixture.workspaceId,
    profileBuildRunId: otherRun.run.id,
    targetRoleId: fixture.targetRoleId,
    documentVersion: "persona-document.v10",
    personaDocument: buildTracePersonaDocument(fixture.workspaceId, fixture.targetRoleId, "persona_commit_other", "Other run fact."),
    sourceManifest: { profileBuildRunId: otherRun.run.id, sourceDocumentIds: [fixture.sourceDocumentId] },
    profileChangeSummary: { profileBuildRunId: otherRun.run.id, changedSections: ["role_profile"] }
  });
  const detail = await traceRepository.getProfileBuildTrace({
    workspaceId: fixture.workspaceId,
    profileBuildRunId: fixture.profileBuildRunId
  });

  expect(detail.versionCommits.map((commit) => commit.id)).toEqual([currentSave.commit?.id]);
  expect(detail.headMovements.map((movement) => movement.toCommitId)).toEqual([currentSave.commit?.id]);
});

test("reads chat detail and reply-status audit", async () => {
  const fixture = await createTraceConsoleFixture();
  const detail = await traceRepository.getPersonaChatTrace({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.chatSessionId,
    userMessageId: fixture.userMessageId
  });

  expect(detail.session.id).toBe(fixture.chatSessionId);
  // Message-level detail now surfaces the selected trace's retrieval-loop intermediate turns (084 §7):
  // user + assistant chat reply + the assistant tool_use round + the tool tool_result round.
  expect(detail.messages.map((message) => message.sender).sort()).toEqual(["assistant", "assistant", "tool", "user"]);
  expect(detail.messages.filter((message) => message.channel === "trace").map((message) => message.content.kind).sort()).toEqual([
    "tool_result",
    "tool_use"
  ]);
  expect(detail.messages.map((message) => personaChatMessageText(message))).toEqual(
    expect.arrayContaining(["How would this profile answer?", "It would answer from stored profile blocks."])
  );
  expect(detail.messages.map((message) => personaChatMessageText(message))).not.toContain("Second trace question");
  expect(detail.messages.map((message) => personaChatMessageText(message))).not.toContain("Second trace answer");
  expect(detail.toolCalls.map((toolCall) => toolCall.toolName)).toContain("assess_persona_reply_status");
  expect(detail.traces).toHaveLength(1);
  expect(detail.replyStatusAudit).toEqual({
    statusToolCallCount: 1,
    personaMessageCount: 1,
    statusToolCallSeenBeforePersonaMessage: true
  });
});

test("Trace Console reads do not change product row counts", async () => {
  const fixture = await createTraceConsoleFixture();
  const before = await countTraceFixtureRows(fixture.workspaceId);
  await traceRepository.getWorkspaceTraceOverview({ workspaceId: fixture.workspaceId });
  await traceRepository.getProfileBuildTrace({ workspaceId: fixture.workspaceId, profileBuildRunId: fixture.profileBuildRunId });
  await traceRepository.getPersonaChatTrace({ workspaceId: fixture.workspaceId, sessionId: fixture.chatSessionId });
  const after = await countTraceFixtureRows(fixture.workspaceId);

  expect(after).toEqual(before);
});

test("Trace Console returns typed not-found errors", async () => {
  await expect(
    traceRepository.getWorkspaceTraceOverview({ workspaceId: "workspace_missing" })
  ).rejects.toMatchObject({ code: "WORKSPACE_NOT_FOUND" } satisfies Partial<TraceConsoleRepositoryError>);
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Creates source, profile build, provider trace, issue, chat, and queue rows for read tests.
async function createTraceConsoleFixture(): Promise<TraceConsoleFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspace = await workspaceRepository.createWorkspace({ displayName: `Trace Console ${suffix}`, ownerId: "user_service_eval" });
  const source = await sourceRepository.persistImportedSource({
    workspaceId: workspace.id,
    sourceKind: "uploaded_conversation",
    filename: `trace-${suffix}.jsonl`,
    rawTextHash: `sha256:trace-${suffix}`,
    storageUri: `artifact://local/workspaces/${workspace.id}/sources/trace-${suffix}.jsonl`,
    retentionPolicy: "discard_after_successful_merge",
    parseStatus: "parsed",
    lifecycleStatus: "staged",
    sourceManifest: { format: "canonical_jsonl" },
    speakers: [
      { sourceSpeakerLabel: `Target ${suffix}`, sampleText: "A sample", messageCount: 1 },
      { sourceSpeakerLabel: `Context ${suffix}`, sampleText: "B sample", messageCount: 1 }
    ],
    messages: [
      {
        sourceMessageId: `m1-${suffix}`,
        orderIndex: 0,
        sourceSpeakerLabel: `Target ${suffix}`,
        text: "A sample",
        replyTo: [],
        sourceSpan: { lineNumber: 1 },
        parserQuality: "exact",
        messageType: "human_message"
      },
      {
        sourceMessageId: `m2-${suffix}`,
        orderIndex: 1,
        sourceSpeakerLabel: `Context ${suffix}`,
        text: "B sample",
        replyTo: [],
        sourceSpan: { lineNumber: 2 },
        parserQuality: "exact",
        messageType: "human_message"
      }
    ],
    importQualityReport: {
      format: "canonical_jsonl",
      status: "parsed",
      messageCount: 2,
      speakerCount: 2,
      warnings: []
    }
  });
  const speakers = await roleRepository.listSourceSpeakers(workspace.id, source.sourceDocument.id);
  const targetRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: `Target Role ${suffix}`,
    profileClass: "target"
  });
  const contextRole = await roleRepository.createWorkspaceRole({
    workspaceId: workspace.id,
    displayName: `Context Role ${suffix}`,
    profileClass: "context"
  });
  for (const draft of [
    { sourceSpeakerId: findSpeakerId(speakers, `Target ${suffix}`), request: { decision: "bind_existing_target", roleId: targetRole.id } as const },
    { sourceSpeakerId: findSpeakerId(speakers, `Context ${suffix}`), request: { decision: "bind_existing_context", roleId: contextRole.id } as const }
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
  const queued = await profileBuildRepository.startProfileBuild({
    workspaceId: workspace.id,
    sourceDocumentIds: [source.sourceDocument.id],
    targetRoleIds: [targetRole.id],
    contextRoleIds: [contextRole.id],
    otherRoleIds: [],
    policyVersion: "policy.v1",
    promptVersion: "prompt.v1"
  });
  await profileBuildRepository.markProfileBuildStarted({ workspaceId: workspace.id, profileBuildRunId: queued.run.id });
  await profileBuildRepository.recordProfileExtractionTrace({
    workspaceId: workspace.id,
    profileBuildRunId: queued.run.id,
    providerSurfaceId: "profile.extract.signal.v1",
    promptTemplateId: "prompt.profile.extract.signal.v1",
    jsonSchemaId: "schema.profile.extract.signal.output.v1",
    policyVersion: "policy.v1",
    requestHash: `hash-${suffix}`,
    redactedRequest: { sourceDocumentIds: [source.sourceDocument.id] },
    parseStatus: "parsed",
    redactedResponse: { signalCount: 1 },
    signalCount: 1,
    warningCount: 0
  });
  await pool.query(
    `INSERT INTO trace_issues (id, workspace_id, trace_scope, scope_id, severity, issue_code, message)
     VALUES ($1, $2, 'profile_build', $3, 'info', 'trace_fixture', 'Trace fixture issue')`,
    [`trace_issue_${suffix}`, workspace.id, queued.run.id]
  );
  const chatSession = await chatRepository.startPersonaChatSession({ workspaceId: workspace.id, targetRoleId: targetRole.id });
  const chatTurn = await chatRepository.recordPersonaChatTurn({
    workspaceId: workspace.id,
    sessionId: chatSession.id,
    userMessageText: "How would this profile answer?",
    personaMessageText: "It would answer from stored profile blocks.",
    targetRoleIds: [targetRole.id],
    usedPersonaCommitIds: [],
    usedProfileBlockIds: [],
    replyStatus: "answered",
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "policy.v1",
    toolCalls: [
      {
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status",
        inputSummary: { profileBlockIds: [] },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded"
      }
    ],
    loopMessages: [
      {
        sender: "assistant",
        content: {
          kind: "tool_use",
          toolCalls: [{ toolCallId: "call_trace_status", toolName: "search_relationship_memory", args: { query: "How would this profile answer?" } }]
        }
      },
      {
        sender: "tool",
        content: {
          kind: "tool_result",
          toolCallId: "call_trace_status",
          toolName: "search_relationship_memory",
          toolKind: "profile_read",
          status: "succeeded",
          summary: { section: "relationship_memory", profileBlockIds: [], outputLength: 42 }
        }
      }
    ]
  });
  await chatRepository.recordPersonaChatTurn({
    workspaceId: workspace.id,
    sessionId: chatSession.id,
    userMessageText: "Second trace question",
    personaMessageText: "Second trace answer",
    targetRoleIds: [targetRole.id],
    usedPersonaCommitIds: [],
    usedProfileBlockIds: [],
    replyStatus: "answered",
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "policy.v1",
    toolCalls: [
      {
        toolName: "assess_persona_reply_status",
        toolKind: "reply_status",
        inputSummary: { profileBlockIds: [] },
        outputSummary: { status: "answered", reasonCode: "ok_profile_context" },
        status: "succeeded"
      }
    ]
  });

  return {
    workspaceId: workspace.id,
    sourceDocumentId: source.sourceDocument.id,
    targetRoleId: targetRole.id,
    profileBuildRunId: queued.run.id,
    chatSessionId: chatSession.id,
    userMessageId: chatTurn.userMessage.id
  };
}

// Finds a source speaker id by label.
function findSpeakerId(speakers: Array<{ id: string; sourceSpeakerLabel: string }>, label: string): string {
  const speaker = speakers.find((item) => item.sourceSpeakerLabel === label);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${label}'.`);
  }

  return speaker.id;
}

// Inserts durable worker run statuses that the Trace Console read model normalizes.
async function insertTraceWorkerRunStatuses(workspaceId: string, statuses: string[]): Promise<void> {
  const suffix = randomUUID().slice(0, 8);
  await Promise.all(
    statuses.map((status, index) =>
      pool.query(
        `INSERT INTO worker_runs
           (id, workspace_id, queue_name, job_id, worker_name, status, attempt_number, started_at, finished_at)
         VALUES ($1, $2, 'profile-build', $3, 'profile-build-worker', $4, 1, now(), $5)`,
        [
          `worker_run_${suffix}_${index}`,
          workspaceId,
          `pm_profile_build_${suffix}_${index}`,
          status,
          status === "started" ? null : new Date()
        ]
      )
    )
  );
}

// Builds a minimal valid PersonaDocument for run-scoping trace tests.
function buildTracePersonaDocument(workspaceId: string, targetRoleId: string, personaCommitId: string, statement: string) {
  return {
    workspaceId,
    targetRoleId,
    personaCommitId,
    roleProfile: {
      summary: "1 verified role profile observation.",
      identityFacts: [{ factId: `fact_${personaCommitId}`, statement }],
      valuesAndMotivations: [],
      preferencesAndBoundaries: []
    },
    dialogueStyleProfile: {
      summary: "No verified dialogue style observations yet.",
      tonePatterns: [],
      expressionPatterns: [],
      repairAndBoundaryPatterns: []
    },
    decisionActionProfile: {
      currentSummary: "尚无决策记录。",
      records: []
    },
    relationshipMemories: [],
    topicMemories: []
  };
}

// Counts product rows before and after read-only Trace Console calls.
async function countTraceFixtureRows(workspaceId: string): Promise<{
  sourceDocuments: number;
  profileBuildRuns: number;
  profileBuildSteps: number;
  workflowToolCalls: number;
  providerTraces: number;
  chatMessages: number;
  chatToolCalls: number;
  chatTraces: number;
}> {
  const result = await pool.query<{
    sourceDocuments: number;
    profileBuildRuns: number;
    profileBuildSteps: number;
    workflowToolCalls: number;
    providerTraces: number;
    chatMessages: number;
    chatToolCalls: number;
    chatTraces: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM source_documents WHERE workspace_id = $1) AS "sourceDocuments",
       (SELECT count(*)::int FROM profile_build_runs WHERE workspace_id = $1) AS "profileBuildRuns",
       (SELECT count(*)::int FROM profile_build_steps WHERE workspace_id = $1) AS "profileBuildSteps",
       (SELECT count(*)::int FROM workflow_tool_calls WHERE workspace_id = $1) AS "workflowToolCalls",
       (SELECT count(*)::int FROM provider_traces WHERE workspace_id = $1) AS "providerTraces",
       (SELECT count(*)::int FROM persona_chat_messages WHERE workspace_id = $1) AS "chatMessages",
       (SELECT count(*)::int FROM persona_chat_tool_calls WHERE workspace_id = $1) AS "chatToolCalls",
       (SELECT count(*)::int FROM persona_chat_traces WHERE workspace_id = $1) AS "chatTraces"`,
    [workspaceId]
  );

  const row = result.rows[0];
  if (row === undefined) {
    throw new Error("Missing count row.");
  }

  return row;
}
