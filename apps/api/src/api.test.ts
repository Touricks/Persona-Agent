// Fastify API foundation tests for system routes, Zod parsing, errors, and OpenAPI export.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance, InjectOptions } from "fastify";
import { Client, Pool } from "pg";
import { expect, test } from "vitest";
import { LocalArtifactStore } from "@persona-memory/object-store";
import {
  AgentChatTranscriptImportRepository,
  PersonaChatModelCallRepository,
  PersonaChatTraceRepository,
  ProfileBuildRepository,
  ProfilePreviewRepository,
  RoleRepository,
  SessionRepository,
  SourceImportRepository,
  TraceConsoleRepository,
  UserRepository,
  WorkerHeartbeatRepository,
  WorkspaceRepository
} from "@persona-memory/db";
import {
  buildPersonaChatModelCallArtifactKey,
  maxBulkDeleteWorkspaceCount,
  personaDocumentVersion,
  profileBuildWorkerUnavailableErrorCode,
  type SaveSpeakerBindingDraftRequest,
  type WorkspaceHomeSummaryResponse
} from "@persona-memory/contracts";
import { AgentChatTranscriptImportService } from "./agent-chat-transcript-import-service";
import { createApiApp, type CreateApiAppOptions } from "./app";
import { AuthService } from "./auth-service";
import { redactApiErrorMessage } from "./errors";
import { PersonaChatService } from "./persona-chat-service";
import { ProfileBuildService } from "./profile-build-service";
import { ProfilePreviewService } from "./profile-preview-service";
import { RoleBindingService } from "./role-binding-service";
import { createRuntimeApiApp, type RuntimeApiApp } from "./server";
import { SourceImportService } from "./source-import-service";
import { TraceConsoleService } from "./trace-console-service";
import { WorkspaceService } from "./workspace-service";

interface SourceImportApiFixture {
  app: Awaited<ReturnType<typeof createApiApp>>;
  pool: Pool;
  bootstrapClient: Client;
  repository: SourceImportRepository;
  workspaceRepository: WorkspaceRepository;
  roleRepository: RoleRepository;
  profileBuildRepository: ProfileBuildRepository;
  profilePreviewRepository: ProfilePreviewRepository;
  chatRepository: PersonaChatTraceRepository;
  agentChatTranscriptImportRepository: AgentChatTranscriptImportRepository;
  traceConsoleRepository: TraceConsoleRepository;
  artifactStore: LocalArtifactStore;
  artifactRoot: string;
  testSchema: string;
}

interface RuntimeSourceImportApiFixture {
  app: RuntimeApiApp["app"];
  runtimeApp: RuntimeApiApp;
  pool: Pool;
  bootstrapClient: Client;
  repository: SourceImportRepository;
  workspaceRepository: WorkspaceRepository;
  roleRepository: RoleRepository;
  profileBuildRepository: ProfileBuildRepository;
  chatRepository: PersonaChatTraceRepository;
  artifactWorkspaceDir: string;
  testSchema: string;
}

interface ApiInjectFixture {
  app: RuntimeApiApp["app"];
}

const testServiceAccountToken = "test-service-account-token";
const testAuthSessionJwtSecret = new TextEncoder().encode("test-auth-session-jwt-secret");
// Task 086 S4: production-default lifecycle-guard timings the direct-construction fixture injects into ProfileBuildService.
const testProfileBuildQueuedTimeoutMs = 120_000;
const testWorkerHealthFreshnessMs = 45_000;

// Seeds one fresh profile-build worker heartbeat so POST /profile-builds passes the task 086 health gate.
// This is data preparation (the worker process is outside the API test boundary), not an internal mock.
async function seedFreshWorkerHeartbeat(pool: Pool): Promise<void> {
  await pool.query(
    `INSERT INTO worker_heartbeats (id, worker_name, queues, last_seen_at)
     VALUES ('api-test-worker:1', 'profile-build-worker', '["profile-build"]'::jsonb, now())
     ON CONFLICT (id) DO UPDATE SET last_seen_at = now(), queues = EXCLUDED.queues`
  );
}

// Wraps app.inject so every call defaults to eval-harness service-account auth unless a test overrides the header itself.
function withServiceAccountAuth(app: FastifyInstance): FastifyInstance {
  const originalInject = app.inject.bind(app);
  app.inject = (async (options: InjectOptions | string) => {
    const normalizedOptions: InjectOptions = typeof options === "string" ? { url: options } : options;
    return originalInject({
      ...normalizedOptions,
      headers: { authorization: `Bearer ${testServiceAccountToken}`, ...normalizedOptions.headers }
    });
  }) as FastifyInstance["inject"];

  return app;
}

// Creates and closes an API app around an injection assertion, defaulting to service-account auth.
async function withApiApp(
  assertion: (app: Awaited<ReturnType<typeof createApiApp>>) => Promise<void>,
  options: CreateApiAppOptions = {}
): Promise<void> {
  const app = withServiceAccountAuth(await createApiApp({ serviceAccountToken: testServiceAccountToken, ...options }));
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
  const workspaceRepository = new WorkspaceRepository(pool);
  const roleRepository = new RoleRepository(pool);
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const profilePreviewRepository = new ProfilePreviewRepository(pool);
  const chatRepository = new PersonaChatTraceRepository(pool);
  const agentChatTranscriptImportRepository = new AgentChatTranscriptImportRepository(pool, {
  chatSessionSummarizer: {
    async summarizeChatSession() {
      return { summaryText: "双方就近况与往昔交换了看法，气氛平和，话题留待下次继续。" };
    }
  }
});
  const traceConsoleRepository = new TraceConsoleRepository(pool);
  const artifactRoot = await mkdtemp(join(tmpdir(), "persona-api-artifacts-"));
  const artifactStore = new LocalArtifactStore({ rootDir: artifactRoot });
  const workspaceService = new WorkspaceService({ workspaceRepository });
  const sourceImportService = new SourceImportService({ repository, workspaceService, artifactStore });
  const roleBindingService = new RoleBindingService({ roleRepository, artifactStore, workspaceService });
  await seedFreshWorkerHeartbeat(pool);
  const profileBuildService = new ProfileBuildService({
    profileBuildRepository,
    workerHeartbeatRepository: new WorkerHeartbeatRepository(pool),
    queuedTimeoutMs: testProfileBuildQueuedTimeoutMs,
    heartbeatFreshnessMs: testWorkerHealthFreshnessMs
  });
  const profilePreviewService = new ProfilePreviewService({ profileBuildRepository, profilePreviewRepository });
  const personaChatService = new PersonaChatService({ personaChatTraceRepository: chatRepository, profilePreviewService });
  const agentChatTranscriptImportService = new AgentChatTranscriptImportService({ agentChatTranscriptImportRepository });
  const traceConsoleService = new TraceConsoleService({
    traceConsoleRepository,
    personaChatModelCallRepository: new PersonaChatModelCallRepository(pool),
    artifactStore
  });
  const authService = new AuthService({
    userRepository: new UserRepository(pool),
    sessionRepository: new SessionRepository(pool),
    jwtSecret: testAuthSessionJwtSecret
  });
  const app = withServiceAccountAuth(
    await createApiApp({
      workspaceService,
      sourceImportService,
      roleBindingService,
      profileBuildService,
      profilePreviewService,
      personaChatService,
      agentChatTranscriptImportService,
      traceConsoleService,
      authService,
      serviceAccountToken: testServiceAccountToken
    })
  );

  return {
    app,
    pool,
    bootstrapClient,
    repository,
    workspaceRepository,
    roleRepository,
    profileBuildRepository,
    profilePreviewRepository,
    chatRepository,
    agentChatTranscriptImportRepository,
    traceConsoleRepository,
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

// Creates the production bootstrap app with isolated DB schema and local artifacts.
async function createRuntimeSourceImportApiFixture(): Promise<RuntimeSourceImportApiFixture> {
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
  const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
  const testSchema = `persona_runtime_api_${randomUUID().replaceAll("-", "_")}`;
  const bootstrapClient = new Client({ connectionString: databaseUrl });
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);

  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
  await seedFreshWorkerHeartbeat(pool);
  const artifactWorkspaceDir = await mkdtemp(join(tmpdir(), "persona-runtime-api-artifacts-"));
  const runtimeApp = await createRuntimeApiApp({
    loadEnvLocal: false,
    logger: false,
    env: {
      PERSONA_LOCAL_WORKSPACE_DIR: artifactWorkspaceDir,
      EVAL_HARNESS_SERVICE_TOKEN: testServiceAccountToken
    },
    pool,
    // E5: the summarizer is a true provider boundary — the runtime test injects a stub so the
    // real service wiring is exercised without TEXT_* calls.
    chatSessionSummarizer: {
      async summarizeChatSession() {
        return { summaryText: "双方就近况交换了看法，气氛平和，话题留待下次继续。" };
      }
    }
  });

  return {
    app: withServiceAccountAuth(runtimeApp.app),
    runtimeApp,
    pool,
    bootstrapClient,
    repository: new SourceImportRepository(pool),
    workspaceRepository: new WorkspaceRepository(pool),
    profileBuildRepository: new ProfileBuildRepository(pool),
    roleRepository: new RoleRepository(pool),
    chatRepository: new PersonaChatTraceRepository(pool),
    artifactWorkspaceDir,
    testSchema
  };
}

// Creates and cleans up a production-bootstrap API fixture around an assertion.
async function withRuntimeSourceImportApi(assertion: (fixture: RuntimeSourceImportApiFixture) => Promise<void>): Promise<void> {
  const fixture = await createRuntimeSourceImportApiFixture();
  try {
    await assertion(fixture);
  } finally {
    await fixture.runtimeApp.close();
    await fixture.pool.end();
    await fixture.bootstrapClient.query(`DROP SCHEMA IF EXISTS ${fixture.testSchema} CASCADE`);
    await fixture.bootstrapClient.end();
    await rm(fixture.artifactWorkspaceDir, { recursive: true, force: true });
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
  return readFileSync(fileURLToPath(new URL("../../../fixtures/input_example/1604-chapter0-feishu.txt", import.meta.url)), "utf8");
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

test("runtime server bootstrap injects workspace source import role binding and profile build readiness", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({ method: "GET", url: "/api/system/ready" });
    const body = response.json() as { checks: Array<{ name: string; source: string; status: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.checks).toContainEqual({
      name: "workspace-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-workspace-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "source-import-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-source-import-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "role-binding-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-role-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "profile-build-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-profile-build-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "profile-preview-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-profile-preview-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "persona-chat-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-persona-chat-trace-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-agent-chat-transcript-import-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "trace-console-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "agent-chat-transcript-import-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-trace-console-repository",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "local-artifact-store",
      source: "runtime-dependency",
      status: "ready"
    });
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
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/home-summary");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/sources");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/roles");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/sources/:sourceDocumentId/speaker-bindings");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/profile-builds");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/profile-preview");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/profile-preview/restore-head");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/persona-chat/sessions");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/chat-transcript-imports");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace/chat/:sessionId");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId/model-calls");
    expect(Object.keys(document.paths)).toContain(
      "/api/workspaces/:workspaceId/trace/chat/:sessionId/:userMessageId/model-calls/:modelCallId"
    );
    expect(Object.keys(document.paths)).not.toContain("/test");
  });
});

test("workspace route reports missing dependency only when service is deliberately omitted", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Missing Svc WS" }
    });
    const body = response.json() as { error: { code: string; message: string } };

    expect(response.statusCode).toBe(503);
    expect(body.error.code).toBe("API_DEPENDENCY_MISSING");
    expect(body.error.message).toBe("Workspace service is not configured.");
  });
});

test("source import route reports missing dependency only when service is deliberately omitted", async () => {
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
  const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
  const testSchema = `persona_missing_source_svc_${randomUUID().replaceAll("-", "_")}`;
  const bootstrapClient = new Client({ connectionString: databaseUrl });
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });

  try {
    // Configures workspaceService (so ownership resolves) while deliberately omitting sourceImportService.
    const workspaceService = new WorkspaceService({ workspaceRepository: new WorkspaceRepository(pool) });
    const app = withServiceAccountAuth(await createApiApp({ workspaceService, serviceAccountToken: testServiceAccountToken }));
    try {
      const createResponse = await app.inject({ method: "POST", url: "/api/workspaces", payload: { displayName: "Missing Import" } });
      const workspaceId = (createResponse.json() as { workspace: { id: string } }).workspace.id;

      const response = await app.inject({
        method: "POST",
        url: `/api/workspaces/${workspaceId}/sources`,
        payload: {
          sourceKind: "uploaded_conversation",
          sourceFormat: "feishu_text",
          filename: "feishu_input.txt",
          rawText: "说话人 1 00:01\n你好"
        }
      });
      const body = response.json() as { error: { code: string; message: string } };

      expect(response.statusCode).toBe(503);
      expect(body.error.code).toBe("API_DEPENDENCY_MISSING");
      expect(body.error.message).toBe("Source import service is not configured.");
    } finally {
      await app.close();
    }
  } finally {
    await pool.end();
    await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
    await bootstrapClient.end();
  }
});

// Creates an isolated-schema app with a real, owned workspace so a single downstream service's absence can be tested in isolation.
async function withMissingServiceWorkspace(
  extraOptions: CreateApiAppOptions,
  assertion: (app: FastifyInstance, workspaceId: string) => Promise<void>
): Promise<void> {
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
  const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
  const testSchema = `persona_missing_svc_${randomUUID().replaceAll("-", "_")}`;
  const bootstrapClient = new Client({ connectionString: databaseUrl });
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });

  try {
    const workspaceService = new WorkspaceService({ workspaceRepository: new WorkspaceRepository(pool) });
    const app = withServiceAccountAuth(
      await createApiApp({ workspaceService, serviceAccountToken: testServiceAccountToken, ...extraOptions })
    );
    try {
      const createResponse = await app.inject({ method: "POST", url: "/api/workspaces", payload: { displayName: "Missing Svc WS" } });
      const workspaceId = (createResponse.json() as { workspace: { id: string } }).workspace.id;
      await assertion(app, workspaceId);
    } finally {
      await app.close();
    }
  } finally {
    await pool.end();
    await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
    await bootstrapClient.end();
  }
}

test("persona chat session route reports missing dependency only when service is deliberately omitted", async () => {
  await withMissingServiceWorkspace({}, async (app, workspaceId) => {
    const response = await app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/persona-chat/sessions`,
      payload: {
        targetRoleId: "role_missing"
      }
    });
    const body = response.json() as { error: { code: string; message: string } };

    expect(response.statusCode).toBe(503);
    expect(body.error.code).toBe("API_DEPENDENCY_MISSING");
    expect(body.error.message).toBe("Persona Chat service is not configured.");
  });
});

test("agent chat transcript import route reports missing dependency only when service is deliberately omitted", async () => {
  await withMissingServiceWorkspace({}, async (app, workspaceId) => {
    const response = await app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/chat-transcript-imports`,
      payload: {
        sessionId: "chat_session_missing",
        allowedUpdateOwnerRoleId: "role_owner",
        policyVersion: "persona-memory-v10-p0",
        promptVersion: "prompt.agent-chat-import.v1"
      }
    });
    const body = response.json() as { error: { code: string; message: string } };

    expect(response.statusCode).toBe(503);
    expect(body.error.code).toBe("API_DEPENDENCY_MISSING");
    expect(body.error.message).toBe("Agent Chat transcript import service is not configured.");
  });
});

interface AuthApiFixture {
  app: FastifyInstance;
  pool: Pool;
  bootstrapClient: Client;
  testSchema: string;
}

// Creates an isolated-schema API app wired with a real AuthService and no service-account bypass, for cookie-flow tests.
async function createAuthApiFixture(): Promise<AuthApiFixture> {
  const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
  const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
  const testSchema = `persona_auth_api_${randomUUID().replaceAll("-", "_")}`;
  const bootstrapClient = new Client({ connectionString: databaseUrl });
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);

  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
  const workspaceService = new WorkspaceService({ workspaceRepository: new WorkspaceRepository(pool) });
  const authService = new AuthService({
    userRepository: new UserRepository(pool),
    sessionRepository: new SessionRepository(pool),
    jwtSecret: testAuthSessionJwtSecret
  });
  const app = await createApiApp({ authService, workspaceService });

  return { app, pool, bootstrapClient, testSchema };
}

// Creates and cleans up an auth-focused API fixture around an assertion.
async function withAuthApi(assertion: (fixture: AuthApiFixture) => Promise<void>): Promise<void> {
  const fixture = await createAuthApiFixture();
  try {
    await assertion(fixture);
  } finally {
    await fixture.app.close();
    await fixture.pool.end();
    await fixture.bootstrapClient.query(`DROP SCHEMA IF EXISTS ${fixture.testSchema} CASCADE`);
    await fixture.bootstrapClient.end();
  }
}

// Extracts the pm_session Set-Cookie value's name=value pair for use as a Cookie request header.
function extractSessionCookieHeader(response: { headers: Record<string, unknown> }): string {
  const setCookie = response.headers["set-cookie"];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (typeof raw !== "string") {
    throw new Error("Expected a set-cookie response header.");
  }

  return raw.split(";")[0] ?? "";
}

test("register creates an account, signs in with a session cookie, and reads it back via /api/auth/session", async () => {
  await withAuthApi(async (fixture) => {
    const registerResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "new-user@example.com", password: "correct-horse-battery" }
    });
    expect(registerResponse.statusCode).toBe(201);
    expect((registerResponse.json() as { user: { email: string } }).user.email).toBe("new-user@example.com");

    const sessionResponse = await fixture.app.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: { cookie: extractSessionCookieHeader(registerResponse) }
    });

    expect(sessionResponse.statusCode).toBe(200);
    expect((sessionResponse.json() as { user: { email: string } }).user.email).toBe("new-user@example.com");
  });
});

test("logout revokes the session so it no longer authenticates", async () => {
  await withAuthApi(async (fixture) => {
    const registerResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "logout-user@example.com", password: "correct-horse-battery" }
    });
    const cookieHeader = extractSessionCookieHeader(registerResponse);

    const logoutResponse = await fixture.app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie: cookieHeader } });
    expect(logoutResponse.statusCode).toBe(200);

    const sessionAfterLogout = await fixture.app.inject({ method: "GET", url: "/api/auth/session", headers: { cookie: cookieHeader } });
    expect(sessionAfterLogout.statusCode).toBe(401);
  });
});

test("login rejects an incorrect or unknown email with the same invalid-credentials error", async () => {
  await withAuthApi(async (fixture) => {
    await fixture.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "wrong-pass@example.com", password: "correct-horse-battery" }
    });

    const badPassword = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "wrong-pass@example.com", password: "incorrect-password" }
    });
    const unknownEmail = await fixture.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "missing@example.com", password: "incorrect-password" }
    });

    expect(badPassword.statusCode).toBe(401);
    expect(unknownEmail.statusCode).toBe(401);
    expect((badPassword.json() as { error: { code: string } }).error.code).toBe("AUTH_INVALID_CREDENTIALS");
    expect((unknownEmail.json() as { error: { code: string } }).error.code).toBe("AUTH_INVALID_CREDENTIALS");
  });
});

test("workspace routes require authentication and scope the catalog to the session's own user", async () => {
  await withAuthApi(async (fixture) => {
    const unauthenticated = await fixture.app.inject({ method: "GET", url: "/api/workspaces" });
    expect(unauthenticated.statusCode).toBe(401);

    const userACookie = extractSessionCookieHeader(
      await fixture.app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email: "owner-a@example.com", password: "correct-horse-battery" }
      })
    );
    const userBCookie = extractSessionCookieHeader(
      await fixture.app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email: "owner-b@example.com", password: "correct-horse-battery" }
      })
    );

    const createdByA = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      headers: { cookie: userACookie },
      payload: { displayName: "Owner A WS" }
    });
    expect(createdByA.statusCode).toBe(201);
    const workspaceIdA = (createdByA.json() as { workspace: { id: string } }).workspace.id;

    const listAsA = await fixture.app.inject({ method: "GET", url: "/api/workspaces", headers: { cookie: userACookie } });
    const listAsB = await fixture.app.inject({ method: "GET", url: "/api/workspaces", headers: { cookie: userBCookie } });
    expect((listAsA.json() as { workspaces: Array<{ id: string }> }).workspaces.map((workspace) => workspace.id)).toContain(workspaceIdA);
    expect((listAsB.json() as { workspaces: Array<{ id: string }> }).workspaces.map((workspace) => workspace.id)).not.toContain(workspaceIdA);

    const getAsB = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${workspaceIdA}`, headers: { cookie: userBCookie } });
    expect(getAsB.statusCode).toBe(404);
  });
});

test("workspace route lists empty workspaces", async () => {
  await withSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({ method: "GET", url: "/api/workspaces" });
    const body = response.json() as { workspaces: unknown[] };

    expect(response.statusCode).toBe(200);
    expect(body.workspaces).toEqual([]);
  });
});

test("workspace routes reject display names longer than 15 characters", async () => {
  await withSourceImportApi(async (fixture) => {
    const tooLong = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Sixteen chars!!!" }
    });
    expect(tooLong.statusCode).toBe(400);
    expect((tooLong.json() as { error: { code: string } }).error.code).toBe("API_VALIDATION_ERROR");

    const cjkResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "工作区名称一二三四五六七八九十" }
    });
    expect(cjkResponse.statusCode).toBe(201);

    const created = cjkResponse.json() as { workspace: { id: string } };
    const renameTooLong = await fixture.app.inject({
      method: "PATCH",
      url: `/api/workspaces/${created.workspace.id}`,
      payload: { displayName: "abcdefghijklmnop" }
    });
    expect(renameTooLong.statusCode).toBe(400);
  });
});

test("workspace route creates a durable workspace", async () => {
  await withSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "API Workspace" }
    });
    const body = response.json() as { workspace: { id: string; displayName: string; lastActivityAt: string } };
    const stored = await fixture.workspaceRepository.getWorkspace(body.workspace.id);

    expect(response.statusCode).toBe(201);
    expect(body.workspace.displayName).toBe("API Workspace");
    expect(body.workspace.lastActivityAt).toBeTruthy();
    expect(stored).toMatchObject({ id: body.workspace.id, displayName: "API Workspace" });
  });
});

test("workspace route gets updates and deletes a workspace", async () => {
  await withSourceImportApi(async (fixture) => {
    const createResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "CRUD Workspace" }
    });
    const createBody = createResponse.json() as { workspace: { id: string; displayName: string } };
    const workspaceUrl = `/api/workspaces/${createBody.workspace.id}`;
    const getResponse = await fixture.app.inject({ method: "GET", url: workspaceUrl });
    const updateResponse = await fixture.app.inject({
      method: "PATCH",
      url: workspaceUrl,
      payload: { displayName: "Renamed WS" }
    });
    const updateBody = updateResponse.json() as { workspace: { id: string; displayName: string } };
    const listResponse = await fixture.app.inject({ method: "GET", url: "/api/workspaces" });
    const listBody = listResponse.json() as { workspaces: Array<{ id: string; displayName: string; counts?: Record<string, number> }> };
    const deleteResponse = await fixture.app.inject({ method: "DELETE", url: workspaceUrl });
    const deleteBody = deleteResponse.json() as { workspaceId: string; deletedAt: string };
    const deletedGetResponse = await fixture.app.inject({ method: "GET", url: workspaceUrl });
    const deletedGetBody = deletedGetResponse.json() as { error: { code: string; message: string } };

    expect(createResponse.statusCode).toBe(201);
    expect(getResponse.statusCode).toBe(200);
    expect(updateResponse.statusCode).toBe(200);
    expect(updateBody.workspace).toMatchObject({ id: createBody.workspace.id, displayName: "Renamed WS" });
    expect(listResponse.statusCode).toBe(200);
    expect(listBody.workspaces).toContainEqual(
      expect.objectContaining({
        id: createBody.workspace.id,
        displayName: "Renamed WS",
        counts: expect.objectContaining({
          sourceDocumentCount: 0,
          workspaceRoleCount: 0,
          targetRoleCount: 0,
          profileBuildRunCount: 0,
          chatSessionCount: 0
        })
      })
    );
    expect(deleteResponse.statusCode).toBe(200);
    expect(deleteBody.workspaceId).toBe(createBody.workspace.id);
    expect(deleteBody.deletedAt).toBeTruthy();
    expect(deletedGetResponse.statusCode).toBe(404);
    expect(deletedGetBody.error).toMatchObject({
      code: "WORKSPACE_NOT_FOUND",
      message: "Workspace not found."
    });
  });
});

test("workspace home summary route returns repository-backed module state", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Home Summary WS");
    const emptyResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/home-summary`
    });
    const emptyBody = emptyResponse.json() as WorkspaceHomeSummaryResponse;
    const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
    const sourceSpeakersResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
    });
    const sourceSpeakersBody = sourceSpeakersResponse.json() as { sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }> };
    await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: { displayName: "Home Target", profileClass: "target" }
    });
    const filledResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/home-summary`
    });
    const filledBody = filledResponse.json() as WorkspaceHomeSummaryResponse;

    expect(emptyResponse.statusCode).toBe(200);
    expect(emptyBody.summary.counts.sourceDocumentCount).toBe(0);
    expect(emptyBody.summary.modules).toContainEqual(expect.objectContaining({ key: "import", status: "waiting" }));
    expect(emptyBody.summary.nextActions[0]).toMatchObject({ key: "import" });
    expect(sourceSpeakersResponse.statusCode).toBe(200);
    expect(sourceSpeakersBody.sourceSpeakers.length).toBeGreaterThan(0);
    expect(filledResponse.statusCode).toBe(200);
    expect(filledBody.summary.workspace.id).toBe(workspaceId);
    expect(filledBody.summary.counts.sourceDocumentCount).toBe(1);
    expect(filledBody.summary.counts.targetRoleCount).toBe(1);
    expect(filledBody.summary.modules).toContainEqual(expect.objectContaining({ key: "roles", status: "ready" }));
    expect(filledBody.summary.nextActions[0]).toMatchObject({ key: "roles" });
  });
});

test("workspace bulk delete rejects invalid workspaceIds payloads", async () => {
  await withSourceImportApi(async (fixture) => {
    const emptyResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces/bulk-delete",
      payload: { workspaceIds: [] }
    });
    const duplicateResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces/bulk-delete",
      payload: { workspaceIds: ["workspace_duplicate", "workspace_duplicate"] }
    });
    const tooManyResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces/bulk-delete",
      payload: {
        workspaceIds: Array.from({ length: maxBulkDeleteWorkspaceCount + 1 }, (_, index) => `workspace_${index}`)
      }
    });

    expect(emptyResponse.statusCode).toBe(400);
    expect(duplicateResponse.statusCode).toBe(400);
    expect(tooManyResponse.statusCode).toBe(400);
    expect((emptyResponse.json() as { error: { code: string } }).error.code).toBe("API_VALIDATION_ERROR");
    expect((duplicateResponse.json() as { error: { code: string } }).error.code).toBe("API_VALIDATION_ERROR");
    expect((tooManyResponse.json() as { error: { code: string } }).error.code).toBe("API_VALIDATION_ERROR");
  });
});

test("workspace bulk delete returns missing ids and deletes none when any workspace is missing", async () => {
  await withSourceImportApi(async (fixture) => {
    const firstWorkspaceId = await createWorkspaceViaApi(fixture, "Bulk Miss One");
    const secondWorkspaceId = await createWorkspaceViaApi(fixture, "Bulk Miss Two");
    const missingWorkspaceId = "workspace_bulk_missing";
    const response = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces/bulk-delete",
      payload: { workspaceIds: [firstWorkspaceId, missingWorkspaceId, secondWorkspaceId] }
    });
    const body = response.json() as { error: { code: string; message: string; issues?: Array<{ message: string }> } };
    const firstGetResponse = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${firstWorkspaceId}` });
    const secondGetResponse = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${secondWorkspaceId}` });

    expect(response.statusCode).toBe(404);
    expect(body.error.code).toBe("WORKSPACE_NOT_FOUND");
    expect(body.error.message).toContain(missingWorkspaceId);
    expect(body.error.issues?.[0]?.message).toContain(missingWorkspaceId);
    expect(firstGetResponse.statusCode).toBe(200);
    expect(secondGetResponse.statusCode).toBe(200);
  });
});

test("workspace bulk delete removes selected workspaces and cascades workspace-scoped rows", async () => {
  await withSourceImportApi(async (fixture) => {
    const firstWorkspaceId = await createWorkspaceViaApi(fixture, "Bulk Del One");
    const secondWorkspaceId = await createWorkspaceViaApi(fixture, "Bulk Del Two");
    const remainingWorkspaceId = await createWorkspaceViaApi(fixture, "Bulk Del Keep");
    await importCanonicalSourceViaApi(fixture, firstWorkspaceId);
    await importCanonicalSourceViaApi(fixture, secondWorkspaceId);
    await importCanonicalSourceViaApi(fixture, remainingWorkspaceId);

    const response = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces/bulk-delete",
      payload: { workspaceIds: [firstWorkspaceId, secondWorkspaceId] }
    });
    const body = response.json() as { deletedWorkspaceIds: string[]; deletedAt: string };
    const firstGetResponse = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${firstWorkspaceId}` });
    const secondGetResponse = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${secondWorkspaceId}` });
    const remainingGetResponse = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${remainingWorkspaceId}` });
    const deletedSourceCount = await countSourceDocumentsForWorkspaces(fixture.pool, [firstWorkspaceId, secondWorkspaceId]);
    const remainingSourceCount = await countSourceDocumentsForWorkspaces(fixture.pool, [remainingWorkspaceId]);

    expect(response.statusCode).toBe(200);
    expect(body.deletedWorkspaceIds).toEqual([firstWorkspaceId, secondWorkspaceId]);
    expect(body.deletedAt).toBeTruthy();
    expect(firstGetResponse.statusCode).toBe(404);
    expect(secondGetResponse.statusCode).toBe(404);
    expect(remainingGetResponse.statusCode).toBe(200);
    expect(deletedSourceCount).toBe(0);
    expect(remainingSourceCount).toBe(1);
  });
});

test("source import with missing workspace returns WORKSPACE_NOT_FOUND", async () => {
  await withSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces/workspace_missing/sources",
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "1604-chapter0-feishu.txt",
        rawText: readReferenceFeishuTranscript()
      }
    });
    const body = response.json() as { error: { code: string; message: string } };
    const sourceCount = await countAllSourceDocuments(fixture.pool);

    expect(response.statusCode).toBe(404);
    expect(body.error).toMatchObject({
      code: "WORKSPACE_NOT_FOUND",
      message: "Workspace not found."
    });
    expect(sourceCount).toBe(0);
  });
});

test("runtime source import route uses real DB and ArtifactStore dependencies", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Runtime Import" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };
    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "1604-chapter0-feishu.txt",
        rawText: readReferenceFeishuTranscript()
      }
    });
    const importBody = importResponse.json() as {
      sourceDocument: { id: string };
      canonicalMessageCount: number;
      storageUri: string;
    };
    const counts = await fixture.repository.countSourceRows(importBody.sourceDocument.id);

    expect(workspaceResponse.statusCode).toBe(201);
    expect(importResponse.statusCode).toBe(201);
    expect(importResponse.json()).not.toMatchObject({
      error: { code: "API_DEPENDENCY_MISSING" }
    });
    expect(importBody.storageUri).toMatch(/^artifact:\/\/local\//u);
    expect(importBody.canonicalMessageCount).toBe(597);
    expect(counts).toMatchObject({
      sourceDocuments: 1,
      canonicalMessages: importBody.canonicalMessageCount,
      importQualityReports: 1
    });
  });
});

test("runtime role routes use real RoleBindingService dependencies", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Runtime Roles" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };
    const rolesResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceBody.workspace.id}/roles`
    });
    const sourcesResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`
    });

    expect(workspaceResponse.statusCode).toBe(201);
    expect(rolesResponse.statusCode).toBe(200);
    expect(rolesResponse.json()).toEqual({ roles: [] });
    expect(sourcesResponse.statusCode).toBe(200);
    expect(sourcesResponse.json()).toEqual({ sources: [] });
  });
});

test("runtime profile build route uses real ProfileBuildService dependencies", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: {
        sourceDocumentIds: [ready.sourceDocumentId],
        targetRoleIds: [ready.targetRoleId],
        contextRoleIds: [ready.contextRoleId],
        otherRoleIds: [],
        policyVersion: "policy.runtime.v1",
        promptVersion: "prompt.runtime.v1"
      }
    });
    const body = response.json() as { run?: { id: string; status: string }; error?: { code: string } };
    const traceResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/trace`
    });
    const traceBody = traceResponse.json() as { profileBuilds?: Array<{ profileBuildRunId: string }> };

    expect(response.statusCode).toBe(201);
    expect(body).not.toMatchObject({ error: { code: "API_DEPENDENCY_MISSING" } });
    expect(body.run).toMatchObject({ status: "queued" });
    expect(traceResponse.statusCode).toBe(200);
    expect(traceBody.profileBuilds?.map((run) => run.profileBuildRunId)).toContain(body.run?.id);
  });
});

test("runtime profile preview route uses real ProfilePreviewService dependencies", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Runtime Preview" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };
    const previewResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceBody.workspace.id}/profile-preview`
    });
    const previewBody = previewResponse.json() as { emptyStateReason?: string; targetRoles?: unknown[]; error?: { code: string } };

    expect(workspaceResponse.statusCode).toBe(201);
    expect(previewResponse.statusCode).toBe(200);
    expect(previewBody).not.toMatchObject({ error: { code: "API_DEPENDENCY_MISSING" } });
    expect(previewBody).toMatchObject({ emptyStateReason: "no_target_roles", targetRoles: [] });
  });
});

test("roleplay sessions require a counterpart and refuse deposition with paired typed errors (E6)", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const scope = await prepareAgentChatImportScopeViaApi(fixture);

    // Roleplay session creation without counterpart -> 400 typed.
    const missingCounterpart = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${scope.workspaceId}/persona-chat/sessions`,
      payload: { targetRoleId: scope.personaTargetRoleId, interlocutorMode: "roleplay" }
    });
    expect(missingCounterpart.statusCode).toBe(400);
    expect((missingCounterpart.json() as { error: { code: string } }).error.code).toBe("ROLEPLAY_COUNTERPART_REQUIRED");

    // Data-layer deposition refusal: flip the deposit-candidate session to roleplay and import.
    await fixture.pool.query("UPDATE persona_chat_sessions SET interlocutor_mode = 'roleplay' WHERE id = $1", [scope.sessionId]);
    const forbidden = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${scope.workspaceId}/chat-transcript-imports`,
      payload: {
        sessionId: scope.sessionId,
        allowedUpdateOwnerRoleId: scope.userRoleId,
        policyVersion: "persona-memory-v10-p0",
        promptVersion: "prompt.agent-chat-import.v1"
      }
    });
    expect(forbidden.statusCode).toBe(403);
    expect((forbidden.json() as { error: { code: string } }).error.code).toBe("ROLEPLAY_SESSION_IMPORT_FORBIDDEN");
  });
});

test("runtime agent chat transcript import route uses real AgentChatTranscriptImportService dependencies", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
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
      error?: { code: string };
      sourceDocument?: { sourceKind: string };
      profileBuild?: { run: { targetRoleIds: string[]; contextRoleIds: string[]; status: string } };
    };

    expect(response.statusCode).toBe(201);
    expect(body).not.toMatchObject({ error: { code: "API_DEPENDENCY_MISSING" } });
    expect(body.sourceDocument).toMatchObject({ sourceKind: "agent_chat_transcript" });
    expect(body.profileBuild?.run).toMatchObject({
      targetRoleIds: [scope.userRoleId],
      contextRoleIds: [scope.personaTargetRoleId],
      status: "queued"
    });
  });
});

test("profile preview route returns no-document empty state for target role", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Preview Empty");
    const targetRoleId = await createRoleViaApi(fixture, workspaceId, "Preview Empty Target", "target");
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(targetRoleId)}`
    });
    const body = response.json() as { emptyStateReason?: string; selectedTargetRoleId?: string; personaDocument?: unknown };

    expect(response.statusCode).toBe(200);
    expect(body.selectedTargetRoleId).toBe(targetRoleId);
    expect(body.emptyStateReason).toBe("target_has_no_active_persona_document");
    expect(body.personaDocument).toBeUndefined();
  });
});

test("profile preview route returns active sanitized PersonaDocument dashboard", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const profileBuildRunId = await saveActiveApiPersonaDocument(fixture, ready, "commit_api_preview_1", "API profile summary.");
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(ready.targetRoleId)}`
    });
    const body = response.json() as {
      activeCommit?: { lastProfileBuildRunId?: string; personaCommitId?: string };
      personaDocument?: { relationshipMemories?: Array<{ counterpartRoleId: string }>; roleProfile?: { summary: string } };
      roleDisplayNames?: Record<string, string>;
      selectedTargetRoleId?: string;
      targetRoles?: Array<{ id: string }>;
      versionTimeline?: Array<{ commitNumber: number; isActive: boolean; isSelected: boolean; personaCommitId: string }>;
    };
    const serializedBody = JSON.stringify(body);
    const contextResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(ready.contextRoleId)}`
    });
    const contextBody = contextResponse.json() as { emptyStateReason?: string; personaDocument?: unknown; targetRoles?: Array<{ id: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.selectedTargetRoleId).toBe(ready.targetRoleId);
    expect(body.targetRoles?.map((role) => role.id)).toEqual([ready.targetRoleId]);
    expect(body.activeCommit).toMatchObject({ personaCommitId: "commit_api_preview_1", lastProfileBuildRunId: profileBuildRunId });
    expect(body.versionTimeline).toEqual([
      expect.objectContaining({
        commitNumber: 1,
        personaCommitId: "commit_api_preview_1",
        isActive: true,
        isSelected: true
      })
    ]);
    expect(body.personaDocument).toMatchObject({
      roleProfile: { summary: "API profile summary." },
      relationshipMemories: [{ counterpartRoleId: ready.contextRoleId }]
    });
    expect(body.roleDisplayNames?.[ready.contextRoleId]).toBe("Context");
    expect(serializedBody).not.toContain("RAW_SOURCE_QUOTE");
    expect(serializedBody).not.toContain("sourceSummary");
    expect(serializedBody).not.toContain("examples");
    expect(contextResponse.statusCode).toBe(200);
    expect(contextBody.emptyStateReason).toBe("target_not_found");
    expect(contextBody.personaDocument).toBeUndefined();
    expect(contextBody.targetRoles?.map((role) => role.id)).toEqual([ready.targetRoleId]);
  });
});

test("profile preview route surfaces per-section badge statuses and no-evidence reasons", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const profileBuildRunId = await saveActiveApiPersonaDocument(fixture, ready, "commit_api_badges_1", "Badge profile summary.");
    await fixture.profileBuildRepository.ensureSectionExtractionSteps({ workspaceId: ready.workspaceId, profileBuildRunId });
    await fixture.profileBuildRepository.recordProfileSectionExtractionResult({
      workspaceId: ready.workspaceId,
      profileBuildRunId,
      section: "dialogue_style",
      sectionStatus: "empty_no_evidence",
      noEvidenceReason: "No dialogue style evidence in build scope."
    });
    await fixture.profileBuildRepository.finalizeProfileBuildTrace({
      workspaceId: ready.workspaceId,
      profileBuildRunId,
      summary: {},
      sectionStatuses: {
        role_profile: "extracted",
        dialogue_style: "empty_no_evidence",
        decision_action: "failed_provider"
      }
    });
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(ready.targetRoleId)}`
    });
    const body = response.json() as {
      activeCommit?: { lastProfileBuildRunId?: string };
      noEvidenceReasons?: Record<string, string>;
      sectionStatuses?: Record<string, string>;
    };

    expect(response.statusCode).toBe(200);
    expect(body.activeCommit?.lastProfileBuildRunId).toBe(profileBuildRunId);
    expect(body.sectionStatuses).toMatchObject({
      role_profile: "extracted",
      dialogue_style: "empty_no_evidence",
      decision_action: "failed_provider"
    });
    expect(body.noEvidenceReasons).toMatchObject({ dialogue_style: "No dialogue style evidence in build scope." });
  });
});

test("profile preview route omits badge statuses when the producing run has no per-section outcomes", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_badges_neutral_1", "Neutral badge summary.");
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(ready.targetRoleId)}`
    });
    const body = response.json() as { noEvidenceReasons?: unknown; sectionStatuses?: unknown };

    expect(response.statusCode).toBe(200);
    expect(body.sectionStatuses).toBeUndefined();
    expect(body.noEvidenceReasons).toBeUndefined();
  });
});

test("profile preview restore route moves active head without creating a new commit", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_restore_1", "First profile summary.");
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_restore_2", "Second profile summary.");
    const beforeRestore = await countApiVersionRestoreRows(fixture.pool, ready.workspaceId, ready.targetRoleId);
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-preview/restore-head`,
      payload: {
        workspaceId: ready.workspaceId,
        targetRoleId: ready.targetRoleId,
        toCommitId: "commit_api_restore_1",
        requestedBy: "user"
      }
    });
    const body = response.json() as {
      head?: { activeCommitId?: string };
      headMovementAudit?: { fromCommitId?: string; reason?: string; requestedBy?: string; toCommitId?: string };
    };
    const afterRestore = await countApiVersionRestoreRows(fixture.pool, ready.workspaceId, ready.targetRoleId);
    const previewResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/profile-preview?targetRoleId=${encodeURIComponent(ready.targetRoleId)}`
    });
    const previewBody = previewResponse.json() as { activeCommit?: { personaCommitId?: string }; versionTimeline?: Array<{ isActive: boolean; isSelected: boolean; personaCommitId: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.head?.activeCommitId).toBe("commit_api_restore_1");
    expect(body.headMovementAudit).toMatchObject({
      fromCommitId: "commit_api_restore_2",
      toCommitId: "commit_api_restore_1",
      reason: "restore",
      requestedBy: "user"
    });
    expect(afterRestore.personaVersionCommits).toBe(beforeRestore.personaVersionCommits);
    expect(afterRestore.personaDocuments).toBe(beforeRestore.personaDocuments);
    expect(afterRestore.personaHeadMoveAudits).toBe(beforeRestore.personaHeadMoveAudits + 1);
    expect(afterRestore.activeCommitId).toBe("commit_api_restore_1");
    expect(previewBody.activeCommit?.personaCommitId).toBe("commit_api_restore_1");
    expect(previewBody.versionTimeline).toEqual([
      expect.objectContaining({ personaCommitId: "commit_api_restore_2", isActive: false, isSelected: false }),
      expect.objectContaining({ personaCommitId: "commit_api_restore_1", isActive: true, isSelected: true })
    ]);
  });
});

test("persona chat session route starts a session for an active target profile", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_chat_1", "Chat-ready profile summary.");
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions`,
      payload: {
        targetRoleId: ready.targetRoleId
      }
    });
    const body = response.json() as {
      activeCommitId: string;
      session: { defaultCommitId?: string; id: string; targetRoleId: string };
      targetRole: { id: string; hasActivePersonaDocument: boolean };
    };

    expect(response.statusCode).toBe(201);
    expect(body.activeCommitId).toBe("commit_api_chat_1");
    expect(body.session.id).toMatch(/^chat_session/);
    expect(body.session.targetRoleId).toBe(ready.targetRoleId);
    expect(body.session.defaultCommitId).toBe("commit_api_chat_1");
    expect(body.targetRole).toMatchObject({ id: ready.targetRoleId, hasActivePersonaDocument: true });
  });
});

test("persona chat session detail routes read sessions and messages", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_chat_detail_1", "Chat detail profile summary.");
    const startResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions`,
      payload: {
        targetRoleId: ready.targetRoleId
      }
    });
    const startBody = startResponse.json() as { session: { id: string } };
    const listResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions`
    });
    const detailResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions/${startBody.session.id}`
    });
    const messagesResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions/${startBody.session.id}/messages`
    });
    const listBody = listResponse.json() as { sessions: Array<{ id: string }> };
    const detailBody = detailResponse.json() as {
      session: { defaultCommitId?: string; id: string };
      targetRole: { activeCommitId?: string; displayName: string; hasActivePersonaDocument: boolean };
    };
    const messagesBody = messagesResponse.json() as { messages: unknown[] };

    expect(listResponse.statusCode).toBe(200);
    expect(listBody.sessions.map((session) => session.id)).toContain(startBody.session.id);
    expect(detailResponse.statusCode).toBe(200);
    expect(detailBody.session).toMatchObject({ id: startBody.session.id, defaultCommitId: "commit_api_chat_detail_1" });
    expect(detailBody.targetRole).toMatchObject({
      displayName: "Target",
      hasActivePersonaDocument: true,
      activeCommitId: "commit_api_chat_detail_1"
    });
    expect(messagesResponse.statusCode).toBe(200);
    expect(messagesBody.messages).toEqual([]);
  });
});

test("persona chat message route persists user message and queues response intent", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_chat_message_1", "Chat message profile summary.");
    const startResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions`,
      payload: {
        targetRoleId: ready.targetRoleId
      }
    });
    const startBody = startResponse.json() as { session: { id: string } };
    const beforeMemoryRows = await countApiLongTermMemoryRows(fixture.pool, ready.workspaceId);
    const sendResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions/${startBody.session.id}/messages`,
      payload: {
        messageText: "  How would this target respond?  "
      }
    });
    const sendBody = sendResponse.json() as {
      message: { id: string; sender: string; channel: string; content: { kind: string; text?: string } };
      responseStatus: { status: string; userMessageId: string };
      outbox: { id: string; idempotencyKey: string; jobId: string; jobName: string; queueName: string };
    };
    const messagesResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions/${startBody.session.id}/messages`
    });
    const statusResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions/${startBody.session.id}/messages/${sendBody.message.id}/response-status`
    });
    const outbox = await fixture.pool.query<{ payload: { userMessageId: string }; status: string }>("SELECT payload, status FROM queue_outbox WHERE id = $1", [
      sendBody.outbox.id
    ]);
    const senderCounts = await fixture.pool.query<{ sender: string; count: number }>(
      "SELECT sender, count(*)::int AS count FROM persona_chat_messages WHERE session_id = $1 GROUP BY sender",
      [startBody.session.id]
    );
    const afterMemoryRows = await countApiLongTermMemoryRows(fixture.pool, ready.workspaceId);

    expect(sendResponse.statusCode).toBe(202);
    expect(sendBody.message).toMatchObject({ sender: "user", channel: "chat", content: { kind: "text", text: "How would this target respond?" } });
    expect(sendBody.responseStatus).toMatchObject({ status: "pending", userMessageId: sendBody.message.id });
    expect(sendBody.outbox).toMatchObject({
      queueName: "chat-response",
      jobName: "generate_persona_chat_reply",
      idempotencyKey: `chat:${startBody.session.id}:${sendBody.message.id}`
    });
    expect(messagesResponse.json()).toMatchObject({ messages: [{ id: sendBody.message.id, sender: "user" }] });
    expect(statusResponse.json()).toMatchObject({ userMessageId: sendBody.message.id, status: "pending" });
    expect(outbox.rows[0]).toMatchObject({ payload: { userMessageId: sendBody.message.id }, status: "pending" });
    expect(senderCounts.rows).toEqual([{ sender: "user", count: 1 }]);
    expect(afterMemoryRows).toEqual(beforeMemoryRows);
  });
});

test("persona chat message route rejects invalid message payloads", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    await saveActiveApiPersonaDocument(fixture, ready, "commit_api_chat_invalid_1", "Chat invalid profile summary.");
    const startResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions`,
      payload: {
        targetRoleId: ready.targetRoleId
      }
    });
    const startBody = startResponse.json() as { session: { id: string } };
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/persona-chat/sessions/${startBody.session.id}/messages`,
      payload: {
        messageText: " ",
        sender: "assistant"
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "API_VALIDATION_ERROR" } });
  });
});

test("persona chat session route rejects targets without active PersonaDocument", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Chat Empty WS");
    const targetRoleId = await createRoleViaApi(fixture, workspaceId, "Empty Chat Target", "target");
    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/persona-chat/sessions`,
      payload: {
        targetRoleId
      }
    });
    const body = response.json() as { error: { code: string } };

    expect(response.statusCode).toBe(400);
    expect(body.error.code).toBe("PERSONA_CHAT_TARGET_NOT_READY");
  });
});

test("successful source import touches workspace lastActivityAt", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Activity Touch");
    const oldActivityAt = "2026-01-01T00:00:00.000Z";
    await fixture.pool.query("UPDATE workspaces SET last_activity_at = $2 WHERE id = $1", [workspaceId, oldActivityAt]);

    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "1604-chapter0-feishu.txt",
        rawText: readReferenceFeishuTranscript()
      }
    });
    const workspace = await fixture.workspaceRepository.requireWorkspace(workspaceId);

    expect(importResponse.statusCode).toBe(201);
    expect(Date.parse(workspace.lastActivityAt)).toBeGreaterThan(Date.parse(oldActivityAt));
  });
});

test("source import route rejects invalid payload through Zod", async () => {
  await withRuntimeSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Invalid Payload" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };
    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "empty.txt"
      }
    });
    const body = importResponse.json() as { error: { code: string; issues: Array<{ path: string }> } };
    const sourceCount = await countAllSourceDocuments(fixture.pool);

    expect(importResponse.statusCode).toBe(400);
    expect(body.error.code).toBe("API_VALIDATION_ERROR");
    expect(body.error.issues.map((issue) => issue.path)).toContain("rawText");
    expect(sourceCount).toBe(0);
  });
});

test("source import route persists Feishu transcript rows and raw artifact", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Feishu Import" }
    });
    const workspaceBody = workspaceResponse.json() as { workspace: { id: string } };

    const importResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceBody.workspace.id}/sources`,
      payload: {
        sourceKind: "uploaded_conversation",
        sourceFormat: "feishu_text",
        filename: "1604-chapter0-feishu.txt",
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
    expect(importBody.speakerCount).toBe(25);
    expect(importBody.canonicalMessageCount).toBe(597);
    expect(importBody.importQuality.report).toMatchObject({
      status: "parsed",
      messageCount: importBody.canonicalMessageCount,
      speakerCount: 25
    });
    expect(counts).toEqual({
      sourceDocuments: 1,
      sourceSpeakers: 25,
      canonicalMessages: importBody.canonicalMessageCount,
      importQualityReports: 1
    });
    expect(artifactText).toBe(readReferenceFeishuTranscript());
  });
});

test("source import route rejects malformed canonical JSONL without source rows", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceResponse = await fixture.app.inject({
      method: "POST",
      url: "/api/workspaces",
      payload: { displayName: "Rejected Import" }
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
    const workspaceId = await createWorkspaceViaApi(fixture, "Role Route WS");
    const createResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Candidate",
        note: "Initial note",
        profileClass: "target"
      }
    });
    const createBody = createResponse.json() as { role: { id: string; note: string; profileClass: string } };

    const listResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/roles`
    });
    const listBody = listResponse.json() as { roles: Array<{ id: string; displayName: string; note: string }> };

    const updateResponse = await fixture.app.inject({
      method: "PATCH",
      url: `/api/workspaces/${workspaceId}/roles/${createBody.role.id}`,
      payload: {
        displayName: "Updated Candidate",
        note: "Updated note"
      }
    });
    const updateBody = updateResponse.json() as { role: { id: string; displayName: string; note: string; profileClass: string } };
    const tooLongNoteResponse = await fixture.app.inject({
      method: "PATCH",
      url: `/api/workspaces/${workspaceId}/roles/${createBody.role.id}`,
      payload: {
        note: "x".repeat(501)
      }
    });
    const tooLongNoteBody = tooLongNoteResponse.json() as { error: { code: string } };
    const storedRoles = await fixture.roleRepository.listWorkspaceRoles(workspaceId);

    expect(createResponse.statusCode).toBe(201);
    expect(createBody.role).toMatchObject({ profileClass: "target", note: "Initial note" });
    expect(listResponse.statusCode).toBe(200);
    expect(listBody.roles.map((role) => role.id)).toContain(createBody.role.id);
    expect(updateResponse.statusCode).toBe(200);
    expect(updateBody.role).toMatchObject({
      id: createBody.role.id,
      displayName: "Updated Candidate",
      note: "Updated note",
      profileClass: "target"
    });
    expect(tooLongNoteResponse.statusCode).toBe(400);
    expect(tooLongNoteBody.error.code).toBe("ROLE_NOTE_TOO_LONG");
    expect(storedRoles).toContainEqual(expect.objectContaining({ id: createBody.role.id, note: "Updated note" }));
  });
});

test("role registry route round-trips user_self identity kind and rejects a second self", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Identity WS");
    const selfResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Me",
        profileClass: "target",
        identityKind: "user_self"
      }
    });
    const selfBody = selfResponse.json() as { role: { id: string; identityKind?: string } };

    const listResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/roles`
    });
    const listBody = listResponse.json() as { roles: Array<{ id: string; identityKind?: string }> };

    const duplicateSelfResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Me Again",
        profileClass: "target",
        identityKind: "user_self"
      }
    });
    const duplicateSelfBody = duplicateSelfResponse.json() as { error: { code: string } };

    const importedResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Imported Friend",
        profileClass: "context"
      }
    });
    const importedBody = importedResponse.json() as { role: { identityKind?: string } };

    expect(selfResponse.statusCode).toBe(201);
    expect(selfBody.role.identityKind).toBe("user_self");
    expect(listBody.roles.find((role) => role.id === selfBody.role.id)?.identityKind).toBe("user_self");
    expect(duplicateSelfResponse.statusCode).toBe(409);
    expect(duplicateSelfBody.error.code).toBe("USER_SELF_ROLE_ALREADY_EXISTS");
    expect(importedResponse.statusCode).toBe(201);
    expect(importedBody.role.identityKind).toBe("imported");
  });
});

test("speaker binding routes save per-speaker drafts and commit them as source bindings", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Binding Route");
    const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
    const speakersResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
    });
    const speakersBody = speakersResponse.json() as {
      sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }>;
      bindings: unknown[];
      bindingDrafts: unknown[];
    };
    const speakerA = findApiSpeaker(speakersBody.sourceSpeakers, "Speaker A");
    const speakerB = findApiSpeaker(speakersBody.sourceSpeakers, "Speaker B");
    const speakerC = findApiSpeaker(speakersBody.sourceSpeakers, "Speaker C");
    const draftUrl = (sourceSpeakerId: string): string =>
      `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${sourceSpeakerId}/binding-draft`;
    const contextRoleResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Existing Context",
        profileClass: "context"
      }
    });
    const contextRoleBody = contextRoleResponse.json() as { role: { id: string } };

    // Draft-save validation: wrong role class, name already registered by a role, invalid origin.
    const wrongClassResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerA.id),
      payload: { decision: "bind_existing_target", roleId: contextRoleBody.role.id }
    });
    const takenByRoleResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerA.id),
      payload: { decision: "create_new_target", displayName: "Existing Context" }
    });
    const invalidOriginResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerB.id),
      payload: { decision: "bind_draft_person", originSourceSpeakerId: speakerA.id }
    });

    // Save valid drafts: A creates a new target person, B binds to A's draft person.
    const draftAResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerA.id),
      payload: { decision: "create_new_target", displayName: "Created Target", note: "Created note" }
    });
    const takenByDraftResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerB.id),
      payload: { decision: "create_new_target", displayName: "Created Target" }
    });
    const draftBResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerB.id),
      payload: { decision: "bind_draft_person", originSourceSpeakerId: speakerA.id }
    });

    // Commit is blocked while speaker C has no saved draft.
    const incompleteCommitResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {}
    });
    const incompleteCommitBody = incompleteCommitResponse.json() as { error: { code: string } };
    const legacyPayloadResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {
        decisions: [{ sourceSpeakerId: speakerC.id, decision: "other" }]
      }
    });
    const draftCResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerC.id),
      payload: { decision: "bind_existing_context", roleId: contextRoleBody.role.id }
    });

    // Saved drafts survive reads before commit (refresh persistence read model).
    const persistedSpeakersResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
    });
    const persistedSpeakersBody = persistedSpeakersResponse.json() as {
      bindings: unknown[];
      bindingDrafts: Array<{ sourceSpeakerId: string; decision: string; displayName?: string; originSourceSpeakerId?: string }>;
    };
    const rolesBeforeCommitResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/roles`
    });
    const rolesBeforeCommitBody = rolesBeforeCommitResponse.json() as { roles: Array<{ displayName: string }> };

    const bindingResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
      payload: {}
    });
    const bindingBody = bindingResponse.json() as {
      bindings: Array<{ sourceSpeakerId: string; workspaceRoleId?: string; action: string }>;
      workspaceRoles: Array<{ id: string; displayName: string; note: string; profileClass: string }>;
    };
    const createdTargetRole = bindingBody.workspaceRoles.find((role) => role.displayName === "Created Target");
    const finalSpeakersResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
    });
    const finalSpeakersBody = finalSpeakersResponse.json() as {
      bindings: Array<{ action: string; status: string; workspaceRoleId?: string }>;
      bindingDrafts: unknown[];
    };
    const summariesResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/sources`
    });
    const summariesBody = summariesResponse.json() as {
      sources: Array<{
        sourceDocumentId: string;
        bindingStatus: string;
        canDelete: boolean;
        speakerCount: number;
        confirmedBindingCount: number;
        canonicalMessageCount: number;
      }>;
    };
    const sourceRawPointer = await fixture.pool.query<{ storageUri: string | null; hasStorageKey: boolean }>(
      `SELECT storage_uri AS "storageUri", source_manifest ? 'storageKey' AS "hasStorageKey"
         FROM source_documents
        WHERE id = $1`,
      [sourceDocumentId]
    );
    const draftAfterProcessedResponse = await fixture.app.inject({
      method: "PUT",
      url: draftUrl(speakerA.id),
      payload: { decision: "other" }
    });
    const deleteProcessedResponse = await fixture.app.inject({
      method: "DELETE",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}`
    });

    expect(speakersResponse.statusCode).toBe(200);
    expect(speakersBody.bindings).toHaveLength(0);
    expect(speakersBody.bindingDrafts).toHaveLength(0);
    expect(contextRoleResponse.statusCode).toBe(201);
    expect(wrongClassResponse.statusCode).toBe(400);
    expect((wrongClassResponse.json() as { error: { code: string } }).error.code).toBe("BINDING_ROLE_CLASS_MISMATCH");
    expect(takenByRoleResponse.statusCode).toBe(400);
    expect((takenByRoleResponse.json() as { error: { code: string } }).error.code).toBe("DRAFT_DISPLAY_NAME_TAKEN");
    expect(invalidOriginResponse.statusCode).toBe(400);
    expect((invalidOriginResponse.json() as { error: { code: string } }).error.code).toBe("DRAFT_ORIGIN_INVALID");
    expect(draftAResponse.statusCode).toBe(200);
    expect(takenByDraftResponse.statusCode).toBe(400);
    expect((takenByDraftResponse.json() as { error: { code: string } }).error.code).toBe("DRAFT_DISPLAY_NAME_TAKEN");
    expect(draftBResponse.statusCode).toBe(200);
    expect(incompleteCommitResponse.statusCode).toBe(400);
    expect(incompleteCommitBody.error.code).toBe("BINDING_DECISION_INVALID");
    expect(legacyPayloadResponse.statusCode).toBe(400);
    expect(draftCResponse.statusCode).toBe(200);
    expect(persistedSpeakersBody.bindings).toHaveLength(0);
    expect(persistedSpeakersBody.bindingDrafts).toHaveLength(3);
    expect(persistedSpeakersBody.bindingDrafts).toContainEqual(
      expect.objectContaining({ sourceSpeakerId: speakerA.id, decision: "create_new_target", displayName: "Created Target" })
    );
    expect(persistedSpeakersBody.bindingDrafts).toContainEqual(
      expect.objectContaining({ sourceSpeakerId: speakerB.id, decision: "bind_draft_person", originSourceSpeakerId: speakerA.id })
    );
    expect(rolesBeforeCommitBody.roles.map((role) => role.displayName)).not.toContain("Created Target");
    expect(bindingResponse.statusCode).toBe(201);
    expect(createdTargetRole).toMatchObject({ displayName: "Created Target", note: "Created note", profileClass: "target" });
    expect(bindingBody.workspaceRoles.filter((role) => role.displayName === "Created Target")).toHaveLength(1);
    expect(bindingBody.bindings).toContainEqual(
      expect.objectContaining({ sourceSpeakerId: speakerA.id, action: "create_new_target", workspaceRoleId: createdTargetRole?.id })
    );
    expect(bindingBody.bindings).toContainEqual(
      expect.objectContaining({ sourceSpeakerId: speakerB.id, action: "bind_existing_target", workspaceRoleId: createdTargetRole?.id })
    );
    expect(bindingBody.bindings).toContainEqual(
      expect.objectContaining({ sourceSpeakerId: speakerC.id, action: "bind_existing_context", workspaceRoleId: contextRoleBody.role.id })
    );
    expect(finalSpeakersBody.bindings.filter((binding) => binding.status === "confirmed")).toHaveLength(3);
    expect(finalSpeakersBody.bindingDrafts).toHaveLength(0);
    expect(draftAfterProcessedResponse.statusCode).toBe(409);
    expect((draftAfterProcessedResponse.json() as { error: { code: string } }).error.code).toBe("SOURCE_ALREADY_PROCESSED");
    expect(deleteProcessedResponse.statusCode).toBe(409);
    expect(sourceRawPointer.rows[0]).toMatchObject({ storageUri: null, hasStorageKey: false });
    expect(summariesResponse.statusCode).toBe(200);
    expect(summariesBody.sources).toContainEqual(
      expect.objectContaining({
        sourceDocumentId,
        bindingStatus: "processed",
        canDelete: false,
        speakerCount: 3,
        confirmedBindingCount: 3,
        canonicalMessageCount: 3
      })
    );
  });
});

test("source route deletes pending unbound source only", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Pending Del WS");
    const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
    const rawPointer = await fixture.pool.query<{ storageUri: string | null }>(
      `SELECT storage_uri AS "storageUri" FROM source_documents WHERE id = $1`,
      [sourceDocumentId]
    );
    const storageUri = rawPointer.rows[0]?.storageUri;
    if (storageUri === undefined || storageUri === null) {
      throw new Error("Expected imported source to have storageUri.");
    }
    const storageKey = storageKeyFromLocalUri(storageUri);

    const deleteResponse = await fixture.app.inject({
      method: "DELETE",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}`
    });
    const deleteBody = deleteResponse.json() as { sourceDocumentId: string; deletedAt: string };
    const countResponse = await fixture.pool.query<{ count: number }>("SELECT count(*)::int AS count FROM source_documents WHERE id = $1", [
      sourceDocumentId
    ]);

    expect(deleteResponse.statusCode).toBe(200);
    expect(deleteBody.sourceDocumentId).toBe(sourceDocumentId);
    expect(countResponse.rows[0]?.count).toBe(0);
    await expect(fixture.artifactStore.get(storageKey)).rejects.toThrow();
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
        otherRoleIds: [],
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

test("profile build route rejects a second in-flight start with 409 and reopens after the run is finalized", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const startPayload = {
      sourceDocumentIds: [ready.sourceDocumentId],
      targetRoleIds: [ready.targetRoleId],
      contextRoleIds: [ready.contextRoleId],
      otherRoleIds: [],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1"
    };

    const firstResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: startPayload
    });
    const firstBody = firstResponse.json() as { run: { id: string } };

    const conflictResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: startPayload
    });
    const conflictBody = conflictResponse.json() as { error: { code: string; message: string; requestId: string } };

    expect(firstResponse.statusCode).toBe(201);
    expect(conflictResponse.statusCode).toBe(409);
    expect(conflictBody.error.code).toBe("PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT");
    expect(conflictBody.error.message).toContain(firstBody.run.id);
    expect(typeof conflictBody.error.requestId).toBe("string");
    expect(conflictBody.error.requestId.length).toBeGreaterThan(0);

    // Finalize the in-flight run so the single-flight gate reopens for the workspace.
    await fixture.pool.query("UPDATE profile_build_runs SET status = 'completed' WHERE id = $1", [firstBody.run.id]);

    const recoveredResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: startPayload
    });
    const recoveredBody = recoveredResponse.json() as { run: { id: string; status: string } };

    expect(recoveredResponse.statusCode).toBe(201);
    expect(recoveredBody.run.status).toBe("queued");
    expect(recoveredBody.run.id).not.toBe(firstBody.run.id);
  });
});

test("profile build route rejects the start with 503 when no fresh worker heartbeat covers the queue", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    // Age the fixture-seeded heartbeat past the freshness window so the health gate sees a dead worker.
    await fixture.pool.query("UPDATE worker_heartbeats SET last_seen_at = now() - interval '2 minutes'");

    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: {
        sourceDocumentIds: [ready.sourceDocumentId],
        targetRoleIds: [ready.targetRoleId],
        contextRoleIds: [ready.contextRoleId],
        otherRoleIds: [],
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1"
      }
    });
    const body = response.json() as { error: { code: string; message: string } };
    const runCount = await fixture.pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM profile_build_runs WHERE workspace_id = $1",
      [ready.workspaceId]
    );

    expect(response.statusCode).toBe(503);
    expect(body.error.code).toBe(profileBuildWorkerUnavailableErrorCode);
    expect(body.error.message.length).toBeGreaterThan(0);
    // The gate short-circuits before any run row is written.
    expect(runCount.rows[0]?.count).toBe(0);
  });
});

test("profile build route inline reconcile expires a stale queued run and unblocks a fresh start", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const startPayload = {
      sourceDocumentIds: [ready.sourceDocumentId],
      targetRoleIds: [ready.targetRoleId],
      contextRoleIds: [ready.contextRoleId],
      otherRoleIds: [],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1"
    };

    const firstResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: startPayload
    });
    const firstBody = firstResponse.json() as { run: { id: string }; outbox: { jobId: string } };
    expect(firstResponse.statusCode).toBe(201);

    // Backdate the queued run past the 120s queued timeout while its outbox row stays pending (no worker
    // consumed it). Manipulating the stored created_at is data prep, not a mocked clock.
    await fixture.pool.query("UPDATE profile_build_runs SET created_at = now() - interval '5 minutes' WHERE id = $1", [
      firstBody.run.id
    ]);

    // The second POST runs the inline reconcile first: Q1 expires the stale queued run and terminates its
    // undelivered outbox, releasing the single-flight lock so the fresh run is accepted.
    const secondResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: startPayload
    });
    const secondBody = secondResponse.json() as { run: { id: string; status: string } };
    const staleRunRow = await fixture.pool.query<{ status: string; failure_code: string | null }>(
      "SELECT status, result_summary->>'failureCode' AS failure_code FROM profile_build_runs WHERE id = $1",
      [firstBody.run.id]
    );
    const staleOutboxRow = await fixture.pool.query<{ status: string }>("SELECT status FROM queue_outbox WHERE job_id = $1", [
      firstBody.outbox.jobId
    ]);

    expect(secondResponse.statusCode).toBe(201);
    expect(secondBody.run.status).toBe("queued");
    expect(secondBody.run.id).not.toBe(firstBody.run.id);
    expect(staleRunRow.rows[0]?.status).toBe("failed");
    expect(staleRunRow.rows[0]?.failure_code).toBe(profileBuildWorkerUnavailableErrorCode);
    expect(staleOutboxRow.rows[0]?.status).toBe("failed_final");
  });
});

test("profile build route rejects source discarded by retention cleanup", async () => {
  await withSourceImportApi(async (fixture) => {
    const ready = await prepareProfileBuildScopeViaApi(fixture);
    const firstResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: {
        sourceDocumentIds: [ready.sourceDocumentId],
        targetRoleIds: [ready.targetRoleId],
        contextRoleIds: [ready.contextRoleId],
        otherRoleIds: [],
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1"
      }
    });
    const firstBody = firstResponse.json() as { run: { id: string } };
    await fixture.profileBuildRepository.markProfileBuildStarted({
      workspaceId: ready.workspaceId,
      profileBuildRunId: firstBody.run.id
    });
    await fixture.profileBuildRepository.savePersonaVersion({
      workspaceId: ready.workspaceId,
      profileBuildRunId: firstBody.run.id,
      targetRoleId: ready.targetRoleId,
      documentVersion: personaDocumentVersion,
      personaDocument: buildApiPreviewPersonaDocument(ready, "commit_discarded_api_1", "Discarded source API profile"),
      sourceManifest: { profileBuildRunId: firstBody.run.id, sourceDocumentIds: [ready.sourceDocumentId] },
      profileChangeSummary: { changedSections: ["role_profile"] }
    });
    await fixture.profileBuildRepository.cleanupSourceRetentionAfterMerge({
      workspaceId: ready.workspaceId,
      profileBuildRunId: firstBody.run.id
    });

    const response = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
      payload: {
        sourceDocumentIds: [ready.sourceDocumentId],
        targetRoleIds: [ready.targetRoleId],
        contextRoleIds: [ready.contextRoleId],
        otherRoleIds: [],
        policyVersion: "policy.v1",
        promptVersion: "prompt.v1"
      }
    });
    const body = response.json() as { error: { code: string; message: string } };

    expect(response.statusCode).toBe(400);
    expect(body.error.code).toBe("SOURCE_DOCUMENT_NOT_READY");
    expect(body.error.message).toContain("has already been discarded");
  });
});

test("profile build route rejects incomplete source speaker bindings", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Incomplete WS");
    const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
    const roleResponse = await fixture.app.inject({
      method: "POST",
      url: `/api/workspaces/${workspaceId}/roles`,
      payload: {
        displayName: "Target",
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

test("trace console overview route returns data-backed read-only summaries", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const before = await countApiTraceRows(fixture.pool, scope.workspaceId);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace?limit=10`
    });
    const body = response.json() as {
      imports: Array<{ sourceDocumentId: string }>;
      profileBuilds: Array<{ profileBuildRunId: string; providerTraceCount: number }>;
      chatSessions: Array<{ sessionId: string; traceCount: number }>;
      queueOutbox: unknown[];
      issues: Array<{ scopeId: string }>;
    };
    const after = await countApiTraceRows(fixture.pool, scope.workspaceId);

    expect(response.statusCode).toBe(200);
    expect(body.imports).toContainEqual(expect.objectContaining({ sourceDocumentId: scope.sourceDocumentId }));
    expect(body.profileBuilds).toContainEqual(
      expect.objectContaining({ profileBuildRunId: scope.profileBuildRunId, providerTraceCount: 1 })
    );
    expect(body.chatSessions).toContainEqual(expect.objectContaining({ sessionId: scope.chatSessionId, traceCount: 1 }));
    expect(body.queueOutbox.length).toBeGreaterThan(0);
    expect(body.issues).toContainEqual(expect.objectContaining({ scopeId: scope.profileBuildRunId }));
    expect(after).toEqual(before);
  });
});

test("trace console profile build route returns persisted detail rows", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/profile-build/${scope.profileBuildRunId}`
    });
    const body = response.json() as {
      run: { id: string };
      steps: Array<{ stepName: string }>;
      workflowToolCalls: Array<{ toolName: string }>;
      providerTraces: Array<{ parseStatus: string }>;
      candidateDetail: { summaries: unknown[]; candidatesByTargetRole: unknown[] };
    };

    expect(response.statusCode).toBe(200);
    expect(body.run.id).toBe(scope.profileBuildRunId);
    expect(body.steps.map((step) => step.stepName)).toContain("extract_profile_patch");
    expect(body.workflowToolCalls.map((toolCall) => toolCall.toolName)).toContain("extract_profile_patch");
    expect(body.providerTraces).toContainEqual(expect.objectContaining({ parseStatus: "parsed" }));
    expect(body.candidateDetail).toMatchObject({ summaries: [], candidatesByTargetRole: [] });
  });
});

test("trace console profile build route includes durable candidate summaries", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    await fixture.profileBuildRepository.verifyProfileExtractionCandidates({
      workspaceId: scope.workspaceId,
      profileBuildRunId: scope.profileBuildRunId,
      signalSet: {
        signals: [
          {
            targetRoleHint: "Target",
            section: "dialogue_style",
            observations: [
              {
                claim: "Target prefers concise samples.",
                evidencePointers: [{ messageId: "m1", quote: "A sample" }]
              },
              {
                claim: "Target prefers unsupported samples.",
                evidencePointers: [{ messageId: "m1", quote: "not in canonical text" }]
              }
            ]
          }
        ]
      }
    });
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/profile-build/${scope.profileBuildRunId}`
    });
    const body = response.json() as {
      candidateDetail: {
        summaries: Array<{ acceptedCount: number; rejectedCount: number; rejectionReasons: Array<{ reason: string; count: number }> }>;
        candidatesByTargetRole: Array<{ targetRoleId: string; sections: Array<{ observations: Array<{ claim: string }> }> }>;
      };
      issues: Array<{ issueCode: string }>;
    };

    expect(response.statusCode).toBe(200);
    expect(body.candidateDetail.summaries).toContainEqual(
      expect.objectContaining({
        acceptedCount: 1,
        rejectedCount: 1,
        rejectionReasons: [expect.objectContaining({ reason: "quote_mismatch", count: 1 })]
      })
    );
    expect(body.candidateDetail.candidatesByTargetRole).toContainEqual(
      expect.objectContaining({
        targetRoleId: scope.targetRoleId,
        sections: [expect.objectContaining({ observations: expect.arrayContaining([expect.objectContaining({ claim: "Target prefers concise samples." })]) })]
      })
    );
    expect(body.issues).toContainEqual(expect.objectContaining({ issueCode: "PROFILE_CANDIDATE_REJECTED" }));
  });
});

test("trace console chat route returns reply-status audit detail", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/chat/${scope.chatSessionId}/${scope.userMessageId}`
    });
    const body = response.json() as {
      session: { id: string };
      messages: Array<{ sender: string }>;
      toolCalls: Array<{ toolName: string }>;
      traces: unknown[];
      replyStatusAudit: {
        statusToolCallCount: number;
        personaMessageCount: number;
        statusToolCallSeenBeforePersonaMessage: boolean;
      };
    };

    expect(response.statusCode).toBe(200);
    expect(body.session.id).toBe(scope.chatSessionId);
    expect(body.messages.map((message) => message.sender).sort()).toEqual(["assistant", "user"]);
    expect(body.toolCalls.map((toolCall) => toolCall.toolName)).toContain("assess_persona_reply_status");
    expect(body.traces).toHaveLength(1);
    expect(body.replyStatusAudit).toEqual({
      statusToolCallCount: 1,
      personaMessageCount: 1,
      statusToolCallSeenBeforePersonaMessage: true
    });
  });
});

test("trace console model-calls route lists reference rows in call_seq order", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    await seedModelCalls(fixture, scope);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/chat/${scope.chatSessionId}/${scope.userMessageId}/model-calls`
    });
    const body = response.json() as { modelCalls: Array<{ callSeq: number; callKind: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.modelCalls.map((call) => call.callSeq)).toEqual([1, 2, 3]);
    expect(body.modelCalls.map((call) => call.callKind)).toEqual(["retrieval_loop", "final_reply", "retrieval_loop"]);
  });
});

test("trace console model-call payload route lazily returns the stored ArtifactStore payload", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const seeded = await seedModelCalls(fixture, scope);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/chat/${scope.chatSessionId}/${scope.userMessageId}/model-calls/${seeded.finalId}`
    });
    const body = response.json() as { ref: { id: string }; payload: { meta: { callKind: string } } | null; reason?: string };

    // The object was seeded under a key that folds in the row id; retrieving its payload here proves the
    // read path reconstructs the same key from ref.id (not the opaque artifactUri) and hits the right blob.
    expect(response.statusCode).toBe(200);
    expect(body.ref.id).toBe(seeded.finalId);
    expect(body.reason).toBeUndefined();
    expect(body.payload?.meta.callKind).toBe("final_reply");
  });
});

test("trace console model-call payload route degrades to payload_missing for a dangling reference", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const seeded = await seedModelCalls(fixture, scope);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/chat/${scope.chatSessionId}/${scope.userMessageId}/model-calls/${seeded.metaOnlyId}`
    });
    const body = response.json() as { payload: unknown; reason?: string };

    expect(response.statusCode).toBe(200);
    expect(body.payload).toBeNull();
    expect(body.reason).toBe("payload_missing");
  });
});

test("trace console model-call payload route rejects a reference from another message with 404", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const seeded = await seedModelCalls(fixture, scope);
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/chat/${scope.chatSessionId}/user_message_other/model-calls/${seeded.finalId}`
    });
    const body = response.json() as { error: { code: string } };

    expect(response.statusCode).toBe(404);
    expect(body.error.code).toBe("CHAT_MODEL_CALL_NOT_FOUND");
  });
});

test("trace console model-call payload route surfaces a typed 502 when the stored object is unreadable", async () => {
  await withSourceImportApi(async (fixture) => {
    const scope = await prepareTraceConsoleApiScope(fixture);
    const repository = new PersonaChatModelCallRepository(fixture.pool);
    const id = `mcref_${randomUUID()}`;
    const base = { workspaceId: scope.workspaceId, sessionId: scope.chatSessionId, userMessageId: scope.userMessageId };
    // Seed a reference whose artifactUri is set (so the read path attempts a store get) but whose object body
    // is not valid JSON — the parse throws a non-not-found error, which must map to a typed 502 rather than
    // the payload_missing degradation reserved for a genuinely absent object.
    const key = buildPersonaChatModelCallArtifactKey({ ...base, callSeq: 1, callKind: "retrieval_loop", callId: id });
    const stored = await fixture.artifactStore.put({ key, body: "not-json{", contentType: "application/json" });
    await repository.insertModelCallRef({
      ...base,
      id,
      callSeq: 1,
      callKind: "retrieval_loop",
      modelRef: "endpoint_test",
      status: "succeeded",
      latencyMs: 12,
      truncated: false,
      artifactUri: stored.storageUri
    });
    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${scope.workspaceId}/trace/chat/${scope.chatSessionId}/${scope.userMessageId}/model-calls/${id}`
    });
    const body = response.json() as { error: { code: string } };

    expect(response.statusCode).toBe(502);
    expect(body.error.code).toBe("MODEL_CALL_PAYLOAD_READ_FAILED");
  });
});

test("trace console route returns typed not-found API errors", async () => {
  await withSourceImportApi(async (fixture) => {
    const response = await fixture.app.inject({
      method: "GET",
      url: "/api/workspaces/workspace_missing/trace"
    });
    const body = response.json() as { error: { code: string } };

    expect(response.statusCode).toBe(404);
    expect(body.error.code).toBe("WORKSPACE_NOT_FOUND");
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

// Counts source documents for a concrete set of workspaces.
async function countSourceDocumentsForWorkspaces(pool: Pool, workspaceIds: readonly string[]): Promise<number> {
  const result = await pool.query<{ count: number }>("SELECT count(*)::int AS count FROM source_documents WHERE workspace_id = ANY($1::text[])", [
    workspaceIds
  ]);

  return result.rows[0]?.count ?? 0;
}

// Creates a workspace through the public API and returns its id.
async function createWorkspaceViaApi(fixture: ApiInjectFixture, displayName: string): Promise<string> {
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
async function importCanonicalSourceViaApi(fixture: ApiInjectFixture, workspaceId: string): Promise<string> {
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
}

interface AgentChatImportApiFixture extends ApiInjectFixture {
  chatRepository: PersonaChatTraceRepository;
}

interface AgentChatImportApiScope {
  workspaceId: string;
  userRoleId: string;
  personaTargetRoleId: string;
  sessionId: string;
}

interface TraceConsoleApiScope {
  workspaceId: string;
  sourceDocumentId: string;
  targetRoleId: string;
  contextRoleId: string;
  profileBuildRunId: string;
  chatSessionId: string;
  userMessageId: string;
}

// Prepares a source, classified roles, and confirmed bindings through public API routes.
async function prepareProfileBuildScopeViaApi(fixture: ApiInjectFixture): Promise<ReadyProfileBuildApiScope> {
  const workspaceId = await createWorkspaceViaApi(fixture, "Build API WS");
  const sourceDocumentId = await importCanonicalSourceViaApi(fixture, workspaceId);
  const speakersResponse = await fixture.app.inject({
    method: "GET",
    url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers`
  });
  const speakersBody = speakersResponse.json() as { sourceSpeakers: Array<{ id: string; sourceSpeakerLabel: string }> };
  const targetRoleId = await createRoleViaApi(fixture, workspaceId, "Target", "target");
  const contextRoleId = await createRoleViaApi(fixture, workspaceId, "Context", "context");

  await bindSpeakersViaApi(fixture, workspaceId, sourceDocumentId, [
    { sourceSpeakerId: findApiSpeaker(speakersBody.sourceSpeakers, "Speaker A").id, decision: "bind_existing_target", roleId: targetRoleId },
    { sourceSpeakerId: findApiSpeaker(speakersBody.sourceSpeakers, "Speaker B").id, decision: "bind_existing_context", roleId: contextRoleId },
    { sourceSpeakerId: findApiSpeaker(speakersBody.sourceSpeakers, "Speaker C").id, decision: "other" }
  ]);

  return { workspaceId, sourceDocumentId, targetRoleId, contextRoleId };
}

// Prepares a Persona Chat transcript and separate user-owned target role for import route tests.
async function prepareAgentChatImportScopeViaApi(fixture: AgentChatImportApiFixture): Promise<AgentChatImportApiScope> {
  const workspaceId = await createWorkspaceViaApi(fixture, "Chat Import WS");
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

// Prepares source, profile build, provider trace, issue, and chat rows for Trace Console routes.
async function prepareTraceConsoleApiScope(fixture: SourceImportApiFixture): Promise<TraceConsoleApiScope> {
  const ready = await prepareProfileBuildScopeViaApi(fixture);
  const response = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
    payload: {
      sourceDocumentIds: [ready.sourceDocumentId],
      targetRoleIds: [ready.targetRoleId],
      contextRoleIds: [ready.contextRoleId],
      otherRoleIds: [],
      policyVersion: "policy.trace.v1",
      promptVersion: "prompt.trace.v1"
    }
  });
  const body = response.json() as { run: { id: string } };
  const profileBuildRunId = body.run.id;
  const traceId = randomUUID().slice(0, 8);

  expect(response.statusCode).toBe(201);
  await fixture.profileBuildRepository.markProfileBuildStarted({ workspaceId: ready.workspaceId, profileBuildRunId });
  await fixture.profileBuildRepository.recordProfileExtractionTrace({
    workspaceId: ready.workspaceId,
    profileBuildRunId,
    providerSurfaceId: "profile.extract.signal.v1",
    promptTemplateId: "prompt.profile.extract.signal.v1",
    jsonSchemaId: "schema.profile.extract.signal.output.v1",
    policyVersion: "policy.trace.v1",
    requestHash: `hash-${traceId}`,
    redactedRequest: { sourceDocumentIds: [ready.sourceDocumentId] },
    parseStatus: "parsed",
    redactedResponse: { signalCount: 1 },
    signalCount: 1,
    warningCount: 0
  });
  await fixture.pool.query(
    `INSERT INTO trace_issues (id, workspace_id, trace_scope, scope_id, severity, issue_code, message)
     VALUES ($1, $2, 'profile_build', $3, 'info', 'trace_api_fixture', 'Trace API fixture issue')`,
    [`trace_issue_${traceId}`, ready.workspaceId, profileBuildRunId]
  );
  const session = await fixture.chatRepository.startPersonaChatSession({
    workspaceId: ready.workspaceId,
    targetRoleId: ready.targetRoleId,
    title: "Trace Console chat"
  });
  const turn = await fixture.chatRepository.recordPersonaChatTurn({
    workspaceId: ready.workspaceId,
    sessionId: session.id,
    userMessageText: "How would this profile answer?",
    personaMessageText: "It would answer from stored profile blocks.",
    targetRoleIds: [ready.targetRoleId],
    usedPersonaCommitIds: [],
    usedProfileBlockIds: [],
    replyStatus: "answered",
    promptVersion: "prompt.persona.reply.generate.v1",
    policyVersion: "policy.trace.v1",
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
    workspaceId: ready.workspaceId,
    sourceDocumentId: ready.sourceDocumentId,
    targetRoleId: ready.targetRoleId,
    contextRoleId: ready.contextRoleId,
    profileBuildRunId,
    chatSessionId: session.id,
    userMessageId: turn.userMessage.id
  };
}

// Seeds 087-A provider model-call reference rows (+ ArtifactStore payload objects) for one chat message:
// seq1 retrieval_loop and seq2 final_reply both carry a stored payload; seq3 is meta_only (no artifactUri)
// so the payload route exercises the payload_missing degradation. Returns the row ids for the read tests.
async function seedModelCalls(
  fixture: SourceImportApiFixture,
  scope: TraceConsoleApiScope
): Promise<{ retrievalId: string; finalId: string; metaOnlyId: string }> {
  const repository = new PersonaChatModelCallRepository(fixture.pool);
  const base = { workspaceId: scope.workspaceId, sessionId: scope.chatSessionId, userMessageId: scope.userMessageId };
  const rows = [
    { id: `mcref_${randomUUID()}`, callSeq: 1, callKind: "retrieval_loop" as const, store: true },
    { id: `mcref_${randomUUID()}`, callSeq: 2, callKind: "final_reply" as const, store: true },
    { id: `mcref_${randomUUID()}`, callSeq: 3, callKind: "retrieval_loop" as const, store: false }
  ];
  const ids = { retrievalId: rows[0]!.id, finalId: rows[1]!.id, metaOnlyId: rows[2]!.id };

  for (const row of rows) {
    let artifactUri: string | undefined;
    if (row.store) {
      const key = buildPersonaChatModelCallArtifactKey({ ...base, callSeq: row.callSeq, callKind: row.callKind, callId: row.id });
      const body = JSON.stringify({
        request: { instructions: "seeded instructions", input: [] },
        meta: { modelRef: "endpoint_test", callKind: row.callKind, durationMs: 12 }
      });
      const reference = await fixture.artifactStore.put({ key, body, contentType: "application/json" });
      artifactUri = reference.storageUri;
    }
    await repository.insertModelCallRef({
      ...base,
      id: row.id,
      callSeq: row.callSeq,
      callKind: row.callKind,
      modelRef: "endpoint_test",
      status: "succeeded",
      latencyMs: 12,
      truncated: false,
      ...(artifactUri === undefined ? {} : { artifactUri })
    });
  }

  return ids;
}

// Creates a workspace role through the public API and returns its id.
async function createRoleViaApi(
  fixture: ApiInjectFixture,
  workspaceId: string,
  displayName: string,
  profileClass: "target" | "context"
): Promise<string> {
  const response = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${workspaceId}/roles`,
    payload: {
      displayName,
      profileClass
    }
  });
  const body = response.json() as { role: { id: string } };

  expect(response.statusCode).toBe(201);
  return body.role.id;
}

// Saves one draft per speaker and commits them through the public API.
async function bindSpeakersViaApi(
  fixture: ApiInjectFixture,
  workspaceId: string,
  sourceDocumentId: string,
  decisions: Array<{ sourceSpeakerId: string } & SaveSpeakerBindingDraftRequest>
): Promise<void> {
  for (const { sourceSpeakerId, ...draftRequest } of decisions) {
    const draftResponse = await fixture.app.inject({
      method: "PUT",
      url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speakers/${sourceSpeakerId}/binding-draft`,
      payload: draftRequest
    });
    expect(draftResponse.statusCode).toBe(200);
  }
  const response = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${workspaceId}/sources/${sourceDocumentId}/speaker-bindings`,
    payload: {}
  });

  expect(response.statusCode).toBe(201);
}

// Starts a build run and saves one active PersonaDocument through the repository transaction.
async function saveActiveApiPersonaDocument(
  fixture: SourceImportApiFixture,
  ready: ReadyProfileBuildApiScope,
  commitId: string,
  summary: string
): Promise<string> {
  const startResponse = await fixture.app.inject({
    method: "POST",
    url: `/api/workspaces/${ready.workspaceId}/profile-builds`,
    payload: {
      sourceDocumentIds: [ready.sourceDocumentId],
      targetRoleIds: [ready.targetRoleId],
      contextRoleIds: [ready.contextRoleId],
      otherRoleIds: [],
      policyVersion: "policy.preview.v1",
      promptVersion: "prompt.preview.v1"
    }
  });
  const startBody = startResponse.json() as { run: { id: string } };
  await fixture.profileBuildRepository.markProfileBuildStarted({
    workspaceId: ready.workspaceId,
    profileBuildRunId: startBody.run.id
  });
  await fixture.profileBuildRepository.savePersonaVersion({
    workspaceId: ready.workspaceId,
    profileBuildRunId: startBody.run.id,
    targetRoleId: ready.targetRoleId,
    documentVersion: personaDocumentVersion,
    personaDocument: buildApiPreviewPersonaDocument(ready, commitId, summary),
    sourceManifest: { profileBuildRunId: startBody.run.id, sourceDocumentIds: [ready.sourceDocumentId] },
    profileChangeSummary: { profileBuildRunId: startBody.run.id, changedSections: ["role_profile"] }
  });

  return startBody.run.id;
}

// Builds one API preview PersonaDocument fixture with raw quote-bearing optional fields.
function buildApiPreviewPersonaDocument(scope: ReadyProfileBuildApiScope, personaCommitId: string, summary: string) {
  const fact = { factId: "fact_api_1", statement: "Target prefers practical answers.", sourceSummary: "RAW_SOURCE_QUOTE" };
  const pattern = { patternId: "pattern_api_1", summary: "Keeps responses concise.", examples: ["RAW_SOURCE_QUOTE"], limits: ["Avoid unsupported claims"] };

  return {
    workspaceId: scope.workspaceId,
    targetRoleId: scope.targetRoleId,
    personaCommitId,
    roleProfile: {
      summary,
      identityFacts: [fact],
      valuesAndMotivations: [pattern],
      preferencesAndBoundaries: [pattern]
    },
    dialogueStyleProfile: {
      summary: "Direct dialogue.",
      tonePatterns: [pattern],
      expressionPatterns: [pattern],
      repairAndBoundaryPatterns: [pattern]
    },
    decisionActionProfile: {
      currentSummary: "Evidence-oriented decisions.",
      records: [
        {
          entryId: "decision_record_api_1",
          importOrdinal: 1,
          sourceDocumentIds: [scope.sourceDocumentId],
          subject: "Planning",
          summary: "Weighs evidence before deciding.",
          content: "Weighs evidence before committing to a plan."
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: scope.contextRoleId,
        currentSummary: "Target -> context relationship.",
        entries: [
          {
            entryId: `relationship_entry_${scope.contextRoleId}`,
            importOrdinal: 1,
            sourceDocumentIds: [scope.sourceDocumentId],
            summary: "Target -> context relationship.",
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
            entryId: "topic_entry_api_1",
            importOrdinal: 1,
            sourceDocumentIds: [scope.sourceDocumentId],
            summary: "Cares about concrete plans.",
            stanceOrPreference: [pattern],
            ongoingThreads: [pattern]
          }
        ]
      }
    ]
  };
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

// Counts version restore rows for one target role and reads its active head pointer.
async function countApiVersionRestoreRows(pool: Pool, workspaceId: string, targetRoleId: string): Promise<{
  activeCommitId: string | null;
  personaDocuments: number;
  personaHeadMoveAudits: number;
  personaVersionCommits: number;
}> {
  const result = await pool.query<{
    activeCommitId: string | null;
    personaDocuments: number;
    personaHeadMoveAudits: number;
    personaVersionCommits: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM persona_documents WHERE workspace_id = $1 AND target_role_id = $2) AS "personaDocuments",
       (SELECT count(*)::int FROM persona_version_commits WHERE workspace_id = $1 AND target_role_id = $2) AS "personaVersionCommits",
       (SELECT count(*)::int FROM persona_head_move_audits WHERE workspace_id = $1 AND target_role_id = $2) AS "personaHeadMoveAudits",
       (SELECT active_commit_id FROM persona_heads WHERE workspace_id = $1 AND target_role_id = $2) AS "activeCommitId"`,
    [workspaceId, targetRoleId]
  );

  return result.rows[0] ?? { activeCommitId: null, personaDocuments: 0, personaHeadMoveAudits: 0, personaVersionCommits: 0 };
}

// Counts rows that Trace Console API calls must not change.
async function countApiTraceRows(pool: Pool, workspaceId: string): Promise<{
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
    throw new Error("Missing trace count row.");
  }

  return row;
}
