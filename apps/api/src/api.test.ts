// Fastify API foundation tests for system routes, Zod parsing, errors, and OpenAPI export.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client, Pool } from "pg";
import { expect, test } from "vitest";
import { LocalArtifactStore } from "@persona-memory/object-store";
import {
  AgentChatTranscriptImportRepository,
  PersonaChatTraceRepository,
  ProfileBuildRepository,
  RoleRepository,
  SourceImportRepository
} from "@persona-memory/db";
import { AgentChatTranscriptImportService } from "./agent-chat-transcript-import-service";
import { createApiApp, type CreateApiAppOptions } from "./app";
import { redactApiErrorMessage } from "./errors";
import { ProfileBuildService } from "./profile-build-service";
import { RoleBindingService } from "./role-binding-service";
import { SourceImportService } from "./source-import-service";

interface SourceImportApiFixture {
  app: Awaited<ReturnType<typeof createApiApp>>;
  pool: Pool;
  bootstrapClient: Client;
  repository: SourceImportRepository;
  roleRepository: RoleRepository;
  profileBuildRepository: ProfileBuildRepository;
  chatRepository: PersonaChatTraceRepository;
  agentChatTranscriptImportRepository: AgentChatTranscriptImportRepository;
  artifactStore: LocalArtifactStore;
  artifactRoot: string;
  testSchema: string;
}

// Creates and closes an API app around an injection assertion.
async function withApiApp(
  assertion: (app: Awaited<ReturnType<typeof createApiApp>>) => Promise<void>,
  options: CreateApiAppOptions = {}
): Promise<void> {
  const app = await createApiApp(options);
  try {
    await assertion(app);
  } finally {
    await app.close();
  }
}

// Creates a source-import-capable API app with isolated DB schema and local artifacts.
async function createSourceImportApiFixture(): Promise<SourceImportApiFixture> {
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
  const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
  const testSchema = `persona_api_${randomUUID().replaceAll("-", "_")}`;
  const bootstrapClient = new Client({ connectionString: databaseUrl });
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);

  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
  const repository = new SourceImportRepository(pool);
  const roleRepository = new RoleRepository(pool);
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const chatRepository = new PersonaChatTraceRepository(pool);
  const agentChatTranscriptImportRepository = new AgentChatTranscriptImportRepository(pool);
  const artifactRoot = await mkdtemp(join(tmpdir(), "persona-api-artifacts-"));
  const artifactStore = new LocalArtifactStore({ rootDir: artifactRoot });
  const sourceImportService = new SourceImportService({ repository, artifactStore });
  const roleBindingService = new RoleBindingService({ roleRepository });
  const profileBuildService = new ProfileBuildService({ profileBuildRepository });
  const agentChatTranscriptImportService = new AgentChatTranscriptImportService({ agentChatTranscriptImportRepository });
  const app = await createApiApp({
    sourceImportService,
    roleBindingService,
    profileBuildService,
    agentChatTranscriptImportService
  });

  return {
    app,
    pool,
    bootstrapClient,
    repository,
    roleRepository,
    profileBuildRepository,
    chatRepository,
    agentChatTranscriptImportRepository,
    artifactStore,
    artifactRoot,
    testSchema
  };
}

// Creates and cleans up a source-import-capable API fixture around an assertion.
async function withSourceImportApi(assertion: (fixture: SourceImportApiFixture) => Promise<void>): Promise<void> {
  const fixture = await createSourceImportApiFixture();
  try {
    await assertion(fixture);
  } finally {
    await fixture.app.close();
    await fixture.pool.end();
    await fixture.bootstrapClient.query(`DROP SCHEMA IF EXISTS ${fixture.testSchema} CASCADE`);
    await fixture.bootstrapClient.end();
    await rm(fixture.artifactRoot, { recursive: true, force: true });
  }
}

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const candidates = [
    join(process.cwd(), "migrations/0000_persona_memory_v10.sql"),
    join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql"),
    join(process.cwd(), "../../packages/db/migrations/0000_persona_memory_v10.sql"),
    fileURLToPath(new URL("../../../packages/db/migrations/0000_persona_memory_v10.sql", import.meta.url))
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[candidates.length - 1] ?? "packages/db/migrations/0000_persona_memory_v10.sql";
}

// Reads the repository-owned Feishu transcript fixture.
function readReferenceFeishuTranscript(): string {
  return readFileSync(fileURLToPath(new URL("../../../docs/reference/input_example/feishu_input.txt", import.meta.url)), "utf8");
}

test("system health route returns typed JSON", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/health?verbose=false" });
    const body = response.json() as { status: string; service: string; verbose: boolean };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("persona-memory-api");
    expect(body.verbose).toBe(false);
  });
});

test("system readiness route returns foundation readiness checks", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/ready" });
    const body = response.json() as { status: string; checks: Array<{ name: string; status: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ready");
    expect(body.checks.map((check) => check.name)).toContain("fastify");
  });
});

test("invalid Zod-parsed query returns typed validation error envelope", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/health?verbose=yes" });
    const body = response.json() as { error: { code: string; issues: unknown[] } };

    expect(response.statusCode).toBe(400);
    expect(body.error.code).toBe("API_VALIDATION_ERROR");
    expect(body.error.issues.length).toBeGreaterThan(0);
  });
});

test("OpenAPI export contains registered system routes and no test route", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/openapi.json" });
    const document = response.json() as { openapi: string; paths: Record<string, unknown> };

    expect(response.statusCode).toBe(200);
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(document.paths)).toContain("/api/system/health");
    expect(Object.keys(document.paths)).toContain("/api/workspaces");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/sources");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/roles");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/profile-builds");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/chat-transcript-imports");
    expect(Object.keys(document.paths)).not.toContain("/test");
  });
});

test("workspace route creates a durable workspace", async () => {
  await withSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "API Workspace" }
    });
    const body = response.json() as { workspace: { id: string; displayName: string } };
    const stored = await fixture.repository.getWorkspaceById(body.workspace.id);

    expect(response.statusCode).toBe(201);
    expect(body.workspace.displayName).toBe("API Workspace");
    expect(stored).toMatchObject({ id: body.workspace.id, displayName: "API Workspace" });
  });
});

test("source import route persists Feishu transcript rows and raw artifact", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Feishu Import Workspace" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };

    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "feishu_input.txt",
        rawText: readReferenceFeishuTranscript()
      }
    });
    const importBody = importResponse.json() as {
      sourceDocument: { id: string; parseStatus: string; lifecycleStatus: string };
      speakerCount: number;
      canonicalMessageCount: number;
      storageUri: string;
      importQuality: { report: { status: string; messageCount: number; speakerCount: number } };
    };
    const counts = await fixture.repository.countSourceRows(importBody.sourceDocument.id);
    const artifact = await fixture.artifactStore.get(storageKeyFromLocalUri(importBody.storageUri));
    const artifactText = new TextDecoder().decode(artifact.body);

    expect(importResponse.statusCode).toBe(201);
    expect(importBody.sourceDocument).toMatchObject({ parseStatus: "parsed", lifecycleStatus: "staged" });
    expect(importBody.speakerCount).toBe(3);
    expect(importBody.canonicalMessageCount).toBeGreaterThan(40);
    expect(importBody.importQuality.report).toMatchObject({
      status: "parsed",
      messageCount: importBody.canonicalMessageCount,
      speakerCount: 3
    });
    expect(counts).toEqual({
      sourceDocuments: 1,
      sourceSpeakers: 3,
      canonicalMessages: importBody.canonicalMessageCount,
      importQualityReports: 1
    });
    expect(artifactText).toContain("文字记录");
  });
});

test("source import route rejects malformed canonical JSONL without source rows", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Rejected Import Workspace" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };

    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "canonical_jsonl",
        filename: "bad.jsonl",
        rawText: JSON.stringify({ speaker: "Candidate" })
      }
    });
    const body = importResponse.json() as { error: { code: string } };
    const sourceCount = await countAllSourceDocuments(fixture.pool);

    expect(importResponse.statusCode).toBe(400);
    expect(body.error.code).toBe("SOURCE_IMPORT_PARSE_ERROR");
    expect(sourceCount).toBe(0);
  });
});

test("role registry routes create list and update workspace roles", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Role Route Workspace");
    const createResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Candidate",
        aliases: ["Speaker 1"],
        profileClass: "target"
      }
    });
    const createBody = createResponse.json() as { role: { id: string; profileClass: string } };

    const listResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/roles`
    });
    const listBody = listResponse.json() as { roles: Array<{ id: string; displayName: string }> };

    const updateResponse = await fixture.app.inject({
      method: "PATCH",
      url: `/api/workspaces/${workspaceId}/roles/${createBody.role.id}`,
      payload: {
        aliases: ["Candidate", "Speaker 1"],
        profileClass: "context"
      }
    });
    const updateBody = updateResponse.json() as { role: { id: string; aliases: string[]; profileClass: string } };
    const storedRoles = await fixture.roleRepository.listWorkspaceRoles(workspaceId);

    expect(createResponse.statusCode).toBe(201);
    expect(createBody.role.profileClass).toBe("target");
    expect(listResponse.statusCode).toBe(200);
    expect(listBody.roles.map((role) => role.id)).toContain(createBody.role.id);
    expect(updateResponse.statusCode).toBe(200);
    expect(updateBody.role).toMatchObject({
      id: createBody.role.id,
      aliases: ["Candidate", "Speaker 1"],
      profileClass: "context"
    });
    expect(storedRoles).toContainEqual(expect.objectContaining({ id: createBody.role.id, profileClass: "context" }));
  });
});

test("speaker binding routes confirm existing create-new unknown and ignore actions", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Binding Route Workspace");
    const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
    const speakersResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
    });
    const speakersBody = speakersResponse.json() as {
      sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
      bindings: unknown[];
    };
    const speakerA = findApiSpeaker(speakersBody.sourceSpeakers, "Speaker A");
    const speakerB = findApiSpeaker(speakersBody.sourceSpeakers, "Speaker B");
    const speakerC = findApiSpeaker(speakersBody.sourceSpeakers, "Speaker C");
    const roleResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Existing Role",
        aliases: [],
        profileClass: "target"
      }
    });
    const roleBody = roleResponse.json() as { role: { id: string } };

    const existingResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {
        sourceSpeakerId: speakerA.id,
        action: "bind_existing",
        workspaceRoleId: roleBody.role.id
      }
    });
    const existingBody = existingResponse.json() as { binding: { id: string; workspaceRoleId: string; action: string } };
    const unknownResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {
        sourceSpeakerId: speakerA.id,
        action: "unknown"
      }
    });
    const unknownBody = unknownResponse.json() as { binding: { id: string; action: string; workspaceRoleId?: string } };
    const createNewResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {
        sourceSpeakerId: speakerB.id,
        action: "create_new",
        newRole: {
          displayName: "Created Role",
          aliases: ["Speaker B"],
          profileClass: "context"
        }
      }
    });
    const createNewBody = createNewResponse.json() as {
      binding: { action: string; workspaceRoleId: string };
      workspaceRole: { id: string; profileClass: string };
    };
    const ignoreResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {
        sourceSpeakerId: speakerC.id,
        action: "ignore"
      }
    });
    const finalSpeakersResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
    });
    const finalSpeakersBody = finalSpeakersResponse.json() as {
      bindings: Array<{ action: string; status: string; workspaceRoleId?: string }>;
    };

    expect(speakersResponse.statusCode).toBe(200);
    expect(speakersBody.bindings).toHaveLength(0);
    expect(existingResponse.statusCode).toBe(201);
    expect(existingBody.binding).toMatchObject({ action: "bind_existing", workspaceRoleId: roleBody.role.id });
    expect(unknownResponse.statusCode).toBe(201);
    expect(unknownBody.binding).toMatchObject({ id: existingBody.binding.id, action: "unknown" });
    expect(unknownBody.binding.workspaceRoleId).toBeUndefined();
    expect(createNewResponse.statusCode).toBe(201);
    expect(createNewBody.workspaceRole).toMatchObject({ profileClass: "context" });
    expect(createNewBody.binding).toMatchObject({ action: "create_new", workspaceRoleId: createNewBody.workspaceRole.id });
    expect(ignoreResponse.statusCode).toBe(201);
    expect(finalSpeakersBody.bindings.filter((binding) => binding.status === "confirmed")).toHaveLength(3);
  });
});

test("profile build route starts queued run after source binding and role classification", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: {
        sourceDocumentIds: [ready.sourceDocumentId],
        targetRoleIds: [ready.targetRoleId],
        contextRoleIds: [ready.contextRoleId],
        otherRoleIds: [ready.otherRoleId],
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1",
        modelRef: "model.v1"
      }
    });
    const body = response.json() as {
      run: { id: string; status: string; sourceDocumentIds: string[]; targetRoleIds: string[] };
      steps: Array<{ stepName: string; status: string }>;
      outbox: { queueName: string; jobName: string; jobId: string };
    };

    expect(response.statusCode).toBe(201);
    expect(body.run).toMatchObject({
      status: "queued",
      sourceDocumentIds: [ready.sourceDocumentId],
      targetRoleIds: [ready.targetRoleId]
    });
    expect(body.steps.map((step) => step.stepName)).toContain("prepare_build");
    expect(body.outbox).toMatchObject({ queueName: "profile-build", jobName: "start_profile_build" });
  });
});

test("profile build route rejects incomplete source speaker bindings", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Incomplete Build API Workspace");
    const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
    const roleResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Target",
        aliases: [],
        profileClass: "target"
      }
    });
    const roleBody = roleResponse.json() as { role: { id: string } };

    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/profile-builds`,
      payload: {
        sourceDocumentIds: [sourceDocumentId],
        targetRoleIds: [roleBody.role.id],
        contextRoleIds: [],
        otherRoleIds: [],
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1"
      }
    });
    const body = response.json() as { error: { code: string } };

    expect(response.statusCode).toBe(400);
    expect(body.error.code).toBe("SPEAKER_BINDING_INCOMPLETE");
  });
});

test("agent chat transcript import route queues user-owned profile build", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareAgentChatImportScopeViaApi(fixture);
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${scope.workspaceId}/chat-transcript-imports`,
      payload: {
        sessionId: scope.sessionId,
        allowedUpdateOwnerRoleId: scope.userRoleId,
        policyVersion: "persona-memory-v10-p0",
        promptVersion: "prompt.agent-chat-import.v1"
      }
    });
    const body = response.json() as {
      transcriptSource: { sourceKind: string; allowedUpdateOwnerRoleId: string };
      sourceDocument: { id: string; sourceKind: string };
      speakerBindings: Array<{ workspaceRoleId: string }>;
      profileBuild: { run: { targetRoleIds: string[]; contextRoleIds: string[]; status: string } };
    };
    const memoryRows = await countApiLongTermMemoryRows(fixture.pool, scope.workspaceId);

    expect(response.statusCode).toBe(201);
    expect(body.transcriptSource).toMatchObject({
      sourceKind: "agent_chat_transcript",
      allowedUpdateOwnerRoleId: scope.userRoleId
    });
    expect(body.sourceDocument.sourceKind).toBe("agent_chat_transcript");
    expect(body.speakerBindings.map((binding) => binding.workspaceRoleId).sort()).toEqual(
      [scope.personaTargetRoleId, scope.userRoleId].sort()
    );
    expect(body.profileBuild.run).toMatchObject({
      targetRoleIds: [scope.userRoleId],
      contextRoleIds: [scope.personaTargetRoleId],
      status: "queued"
    });
    expect(memoryRows).toEqual({
      personaDocuments: 0,
      personaVersionCommits: 0,
      personaHeads: 0,
      personaProfileBlocks: 0
    });
  });
});

test("API error redaction removes secret-bearing connection details", () => {
  const redacted = redactApiErrorMessage(
    "DATABASE_URL=postgres://user:password@localhost/db TEXT_API_KEY=secret REDIS_URL=redis://:secret@localhost:6380"
  );

  expect(redacted).not.toContain("password");
  expect(redacted).not.toContain("secret");
  expect(redacted).toContain("DATABASE_URL=[redacted]");
});

// Converts a local artifact URI back to the adapter storage key.
function storageKeyFromLocalUri(storageUri: string): string {
  const prefix = "artifact://local/";
  if (!storageUri.startsWith(prefix)) {
    throw new Error(`Unexpected local artifact URI: ${storageUri}`);
  }

  return storageUri.slice(prefix.length);
}

// Counts all source documents visible to the fixture pool.
async function countAllSourceDocuments(pool: Pool): Promise<number> {
  const result = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM source_documents");
  return result.rows[0]?.count ?? 0;
}

// Creates a workspace through the public API and returns its id.
async function createWorkspaceViaApi(fixture: SourceImportApiFixture, displayName: string): Promise<string> {
  const response = await fixture.app.inject({
    method: "POST",
    url: "/api/workspaces",
    payload: { displayName }
  });
  const body = response.json() as { workspace: { id: string } };

  expect(response.statusCode).toBe(201);
  return body.workspace.id;
}

// Imports a compact canonical JSONL source and returns the source document id.
async function importCanonicalSourceViaApi(fixture: SourceImportApiFixture, workspaceId: string): Promise<string> {
  const response = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${workspaceId}/sources`,
    payload: {
      sourceKind: "uploaded_conversation",
      sourceFormat: "canonical_jsonl",
      filename: "binding.jsonl",
      rawText: [
        JSON.stringify({ sourceMessageId: "m1", sourceSpeakerLabel: "Speaker A", text: "A sample" }),
        JSON.stringify({ sourceMessageId: "m2", sourceSpeakerLabel: "Speaker B", text: "B sample" }),
        JSON.stringify({ sourceMessageId: "m3", sourceSpeakerLabel: "Speaker C", text: "C sample" })
      ].join("\n")
    }
  });
  const body = response.json() as { sourceDocument: { id: string } };

  expect(response.statusCode).toBe(201);
  return body.sourceDocument.id;
}

// Finds an API source speaker by label for deterministic binding tests.
function findApiSpeaker(
  sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>,
  sourceSpeakerLabel: string
): { id: string; sourceSpeakerLabel: string } {
  const speaker = sourceSpeakers.find((item) => item.sourceSpeakerLabel === sourceSpeakerLabel);
  if (speaker === undefined) {
    throw new Error(`Missing source speaker '${sourceSpeakerLabel}'.`);
  }

  return speaker;
}

interface ReadyProfileBuildApiScope {
  workspaceId: string;
  sourceDocumentId: string;
  targetRoleId: string;
  contextRoleId: string;
  otherRoleId: string;
}

interface AgentChatImportApiScope {
  workspaceId: string;
  userRoleId: string;
  personaTargetRoleId: string;
  sessionId: string;
}

// Prepares a source, classified roles, and confirmed bindings through public API routes.
async function prepareProfileBuildScopeViaApi(fixture: SourceImportApiFixture): Promise<ReadyProfileBuildApiScope> {
  const workspaceId = await createWorkspaceViaApi(fixture, "Profile Build API Workspace");
  const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
  const speakersResponse = await fixture.app.inject({
    method: "GET",
    url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
  });
  const speakersBody = speakersResponse.json() as { sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }> };
  const targetRoleId = await createRoleViaApi(fixture, workspaceId, "Target", "target");
  const contextRoleId = await createRoleViaApi(fixture, workspaceId, "Context", "context");
  const otherRoleId = await createRoleViaApi(fixture, workspaceId, "Other", "other");

  await bindSpeakerViaApi(fixture, workspaceId, sourceDocumentId, findApiSpeaker(speakersBody.sourceSpeakers, "Speaker A").id, targetRoleId);
  await bindSpeakerViaApi(fixture, workspaceId, sourceDocumentId, findApiSpeaker(speakersBody.sourceSpeakers, "Speaker B").id, contextRoleId);
  await bindSpeakerViaApi(fixture, workspaceId, sourceDocumentId, findApiSpeaker(speakersBody.sourceSpeakers, "Speaker C").id, otherRoleId);

  return { workspaceId, sourceDocumentId, targetRoleId, contextRoleId, otherRoleId };
}

// Prepares a Persona Chat transcript and separate user-owned target role for import route tests.
async function prepareAgentChatImportScopeViaApi(fixture: SourceImportApiFixture): Promise<AgentChatImportApiScope> {
  const workspaceId = await createWorkspaceViaApi(fixture, "Agent Chat Import API Workspace");
  const userRoleId = await createRoleViaApi(fixture, workspaceId, "User Owner", "target");
  const personaTargetRoleId = await createRoleViaApi(fixture, workspaceId, "Persona Target", "target");
  const session = await fixture.chatRepository.startPersonaChatSession({
    workspaceId,
    targetRoleId: personaTargetRoleId,
    title: "Import candidate"
  });
  await fixture.chatRepository.recordPersonaChatTurn({
    workspaceId,
    sessionId: session.id,
    userMessageText: "I want my planning preferences remembered.",
    personaMessageText: "This can be represented as your own preference.",
    targetRoleIds: [personaTargetRoleId],
    usedPersonaCommitIds: [],
    usedProfileBlockIds: [],
    replyStatus: "answered",
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "persona-memory-v10-p0",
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

  return { workspaceId, userRoleId, personaTargetRoleId, sessionId: session.id };
}

// Creates a workspace role through the public API and returns its id.
async function createRoleViaApi(
  fixture: SourceImportApiFixture,
  workspaceId: string,
  displayName: string,
  profileClass: "target" | "context" | "other"
): Promise<string> {
  const response = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${workspaceId}/roles`,
    payload: {
      displayName,
      aliases: [],
      profileClass
    }
  });
  const body = response.json() as { role: { id: string } };

  expect(response.statusCode).toBe(201);
  return body.role.id;
}

// Binds a source speaker to an existing role through the public API.
async function bindSpeakerViaApi(
  fixture: SourceImportApiFixture,
  workspaceId: string,
  sourceDocumentId: string,
  sourceSpeakerId: string,
  workspaceRoleId: string
): Promise<void> {
  const response = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
    payload: {
      sourceSpeakerId,
      action: "bind_existing",
      workspaceRoleId
    }
  });

  expect(response.statusCode).toBe(201);
}

// Counts long-term memory rows that API chat import must not create directly.
async function countApiLongTermMemoryRows(pool: Pool, workspaceId: string): Promise<{
  personaDocuments: number;
  personaVersionCommits: number;
  personaHeads: number;
  personaProfileBlocks: number;
}> {
  const result = await pool.query<{
    personaDocuments: number;
    personaVersionCommits: number;
    personaHeads: number;
    personaProfileBlocks: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM persona_documents WHERE workspace_id = $1) AS "personaDocuments",
       (SELECT count(*)::int FROM persona_version_commits WHERE workspace_id = $1) AS "personaVersionCommits",
       (SELECT count(*)::int FROM persona_heads WHERE workspace_id = $1) AS "personaHeads",
       (SELECT count(*)::int FROM persona_profile_blocks WHERE workspace_id = $1) AS "personaProfileBlocks"`,
    [workspaceId]
  );

  return result.rows[0] ?? { personaDocuments: 0, personaVersionCommits: 0, personaHeads: 0, personaProfileBlocks: 0 };
}
