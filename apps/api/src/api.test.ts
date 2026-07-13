// Fastify API foundation tests for system routes, Zod parsing, errors, and OpenAPI export.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance, InjectOptions } from "fastify";
import { Client, Pool } from "pg";
import { expect, test, vi } from "vitest";
import { LocalArtifactStore } from "@persona-memory/object-store";
import {
  AgentChatTranscriptImportRepository,
  computeWorkspaceModelCallRecordIntegrity,
  materializeCompleteRecordIntegrity,
  PersonaChatTraceRepository,
  ProfileBuildRepository,
  ProfilePreviewRepository,
  RoleRepository,
  SessionRepository,
  SourceImportRepository,
  UserRepository,
  WorkerHeartbeatRepository,
  WorkspaceModelCallRepository,
  WorkspaceRepository
} from "@persona-memory/db";
import {
  maxBulkDeleteWorkspaceCount,
  personaDocumentVersion,
  profileBuildWorkerUnavailableErrorCode,
  type SaveSpeakerBindingDraftRequest,
  type WorkspaceHomeSummaryResponse,
  type WorkspaceModelCallMetadata,
  type WorkspaceModelCallRecord,
  type WorkspaceModelCallRetentionAvailability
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
import { WorkspaceModelCallTraceService } from "./workspace-model-call-trace-service";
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
  const workspaceModelCallTraceService = new WorkspaceModelCallTraceService({
    artifactStore,
    repository: new WorkspaceModelCallRepository(pool),
    env: {}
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
      workspaceModelCallTraceService,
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
async function createRuntimeSourceImportApiFixture(input: { useLazyArkSummarizer?: boolean } = {}): Promise<RuntimeSourceImportApiFixture> {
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
      EVAL_HARNESS_SERVICE_TOKEN: testServiceAccountToken,
      ...(input.useLazyArkSummarizer === true
        ? {
            TEXT_BASE_URL: "https://provider.example/api/v3",
            TEXT_ENDPOINT_ID: "endpoint_runtime_session_summary",
            TEXT_API_KEY: "test-runtime-session-summary-key"
          }
        : {})
    },
    pool,
    // E5: the summarizer is a true provider boundary — the runtime test injects a stub so the
    // real service wiring is exercised without TEXT_* calls.
    ...(input.useLazyArkSummarizer === true
      ? {}
      : {
          chatSessionSummarizer: {
            async summarizeChatSession() {
              return { summaryText: "双方就近况交换了看法，气氛平和，话题留待下次继续。" };
            }
          }
        })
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
async function withRuntimeSourceImportApi(
  assertion: (fixture: RuntimeSourceImportApiFixture) => Promise<void>,
  options: { useLazyArkSummarizer?: boolean } = {}
): Promise<void> {
  const fixture = await createRuntimeSourceImportApiFixture(options);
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

test("system health remains process liveness and does not invoke the dynamic readiness provider", async () => {
  const getChecks = vi.fn().mockResolvedValue([
    { name: "trace-object-store-canary", source: "trace-readiness" as const, status: "not_ready" as const, code: "canary_stale" }
  ]);
  await withApiApp(async (app) => {
    const health = await app.inject({ method: "GET", url: "/api/system/health" });

    expect(health.statusCode).toBe(200);
    expect(getChecks).not.toHaveBeenCalled();
    const ready = await app.inject({ method: "GET", url: "/api/system/ready" });

    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toMatchObject({ status: "not_ready" });
    expect(getChecks).toHaveBeenCalledTimes(1);
  }, { readinessProvider: { getChecks } });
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
      name: "workspace-model-call-trace-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "agent-chat-transcript-import-service",
      source: "runtime-dependency",
      status: "ready"
    });
    expect(body.checks).toContainEqual({
      name: "postgres-workspace-model-call-repository",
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
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace/model-calls");
    expect(Object.keys(document.paths)).toContain("/api/workspaces/:workspaceId/trace/model-calls/:modelCallId");
    expect(Object.keys(document.paths)).not.toContain("/api/workspaces/:workspaceId/trace");
    expect(Object.keys(document.paths)).not.toContain("/api/workspaces/:workspaceId/trace/profile-build/:profileBuildRunId");
    expect(Object.keys(document.paths)).not.toContain("/api/workspaces/:workspaceId/trace/chat/:sessionId");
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
    const statusResponse = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${ready.workspaceId}/profile-builds/${body.run?.id ?? "missing"}/status`
    });
    const statusBody = statusResponse.json() as { run?: { id: string; status: string } };

    expect(response.statusCode).toBe(201);
    expect(body).not.toMatchObject({ error: { code: "API_DEPENDENCY_MISSING" } });
    expect(body.run).toMatchObject({ status: "queued" });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusBody.run).toMatchObject({ id: body.run?.id, status: "queued" });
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

test("runtime transcript-import route captures the lazy Ark summary terminal handoff into event and outbox without delaying success", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    id: "resp_runtime_summary_1",
    status: "completed",
    output: [{
      type: "message",
      content: [{ type: "output_text", text: JSON.stringify({ summary: "用户希望将自己的计划偏好记录下来，后续可以继续讨论。" }) }]
    }],
    usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 }
  }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetcher);

  try {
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
      const body = response.json() as { sessionSummary?: string; error?: { code: string } };

      expect(response.statusCode).toBe(201);
      expect(body).not.toMatchObject({ error: { code: "CHAT_SUMMARY_GENERATION_FAILED" } });
      expect(body.sessionSummary).toContain("计划偏好");
      expect(fetcher).toHaveBeenCalledTimes(1);

      const captured = await waitForWorkspaceModelCallCapture(fixture.pool, scope.workspaceId);
      expect(captured).toMatchObject({
        origin: { kind: "chat_session.summarize", sessionId: scope.sessionId },
        provider_surface_id: "persona.chat_session.summarize.v1",
        prompt_template_id: "prompt.persona.chat_session.summarize.v1",
        status: "succeeded",
        logical_record: {
          origin: { kind: "chat_session.summarize", sessionId: scope.sessionId },
          capture: { redactionVersion: "model-call-redaction.v1" },
          output: { response: { id: "resp_runtime_summary_1" } }
        }
      });
      await expect(fixture.pool.query("SELECT count(*)::int AS count FROM persona_chat_model_call_refs")).resolves.toMatchObject({ rows: [{ count: 0 }] });
      await expect(fixture.pool.query("SELECT count(*)::int AS count FROM provider_traces")).resolves.toMatchObject({ rows: [{ count: 0 }] });
    }, { useLazyArkSummarizer: true });
  } finally {
    vi.unstubAllGlobals();
  }
});

test("canonical Trace routes read only ADR-022 metadata and the current events.json snapshot", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    id: "resp_canonical_trace_1",
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ summary: "canonical trace response" }) }] }],
    usage: { input_tokens: 11, output_tokens: 7, total_tokens: 18 }
  }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetcher);
  try {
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
      expect(response.statusCode).toBe(201);
      const captured = await waitForWorkspaceModelCallCapture(fixture.pool, scope.workspaceId);
      const job = await fixture.pool.query<{ desired_epoch: number; desired_epoch_snapshot_at: Date }>(
        "SELECT desired_epoch, desired_epoch_snapshot_at FROM workspace_model_call_projection_jobs WHERE workspace_id = $1",
        [scope.workspaceId]
      );
      const epoch = job.rows[0]?.desired_epoch;
      const snapshotAt = job.rows[0]?.desired_epoch_snapshot_at;
      if (epoch === undefined || snapshotAt === undefined) {
        throw new Error("Expected a canonical projection job for captured model call.");
      }
      const canonicalRecord = {
        ...captured.logical_record,
        capture: {
          ...(captured.logical_record.capture as Record<string, unknown>),
          recoveryCopy: { state: "missing" }
        }
      };
      const traceRepository = new WorkspaceModelCallRepository(fixture.pool);
      const dbMetadata = await traceRepository.getWorkspaceModelCallMetadata(scope.workspaceId, captured.id);
      const dbIntegrity = await traceRepository.getWorkspaceModelCallReadIntegrity(scope.workspaceId, captured.id);
      if (dbMetadata === undefined) {
        throw new Error("Expected captured model-call metadata.");
      }
      const { captureState: _captureState, captureFailure: _captureFailure, ...dbImmutableMetadata } = dbMetadata;
      expect(canonicalRecord).toMatchObject(dbImmutableMetadata);
      expect(dbIntegrity).toEqual({
        attempt: dbMetadata.origin.attempt ?? 1,
        captureSha256: captured.logical_record_sha256,
        logicalRecordSha256: captured.logical_record_sha256
      });
      const availability = { snapshotState: "current", retention: { unavailableCount: 0, reason: null } };
      const snapshot = {
        schemaVersion: "workspace-model-call-events.snapshot.v1",
        workspaceId: scope.workspaceId,
        generation: epoch,
        consistency: "eventual",
        updatedAt: snapshotAt.toISOString(),
        order: ["startedAt:asc", "modelCallId:asc"],
        availability,
        events: [canonicalRecord]
      };
      const snapshotBody = JSON.stringify(snapshot);
      const snapshotSha256 = createHash("sha256").update(snapshotBody, "utf8").digest("hex");
      const artifactStore = new LocalArtifactStore({ rootDir: join(fixture.artifactWorkspaceDir, ".persona", "artifacts") });
      await artifactStore.put({ key: `${scope.workspaceId}/trace/events.json`, body: snapshotBody, contentType: "application/json" });
      await fixture.pool.query(
        `UPDATE workspace_model_call_projection_states
            SET projected_epoch = $2, generation = $2, canonical_sha256 = $3, canonical_bytes = $4,
                availability_state = 'current', availability_detail = $5::jsonb
          WHERE workspace_id = $1`,
        [scope.workspaceId, epoch, snapshotSha256, Buffer.byteLength(snapshotBody, "utf8"), JSON.stringify(availability)]
      );

      const list = await fixture.app.inject({ method: "GET", url: `/api/workspaces/${scope.workspaceId}/trace/model-calls` });
      const listBody = list.json() as { modelCalls: Array<{ modelCallId: string }>; availability: { state: string } };
      const detail = await fixture.app.inject({
        method: "GET",
        url: `/api/workspaces/${scope.workspaceId}/trace/model-calls/${captured.id}`
      });
      const detailBody = detail.json() as { modelCall: { modelCallId: string }; record?: { modelCallId: string }; availability: { state: string } };

      expect(list.statusCode).toBe(200);
      expect(listBody.modelCalls.map((item) => item.modelCallId)).toContain(captured.id);
      expect(listBody.availability.state).toBe("current");
      expect((detailBody as unknown as { error?: unknown }).error).toBeUndefined();
      expect(detail.statusCode).toBe(200);
      expect(detailBody.modelCall.modelCallId).toBe(captured.id);
      expect((detailBody.availability as { code?: string }).code).toBeUndefined();
      expect(detailBody.availability.state).toBe("current");
      expect(detailBody.record).toMatchObject({ modelCallId: captured.id });
      expect(JSON.stringify(detailBody.record)).toContain("canonical trace response");
      expect(JSON.stringify(detailBody)).not.toContain("test-runtime-session-summary-key");

      // Even an attacker who can replace events.json and update its raw projection SHA/byte metadata
      // cannot make altered effective input/output pass the capture-time content binding.
      const tamperedSnapshot = {
        ...snapshot,
        events: [{
          ...canonicalRecord,
          output: { response: { output: "TAMPERED_CANONICAL_OUTPUT" } }
        }]
      };
      const tamperedBody = JSON.stringify(tamperedSnapshot);
      const tamperedSha256 = createHash("sha256").update(tamperedBody, "utf8").digest("hex");
      await artifactStore.put({
        key: `${scope.workspaceId}/trace/events.json`,
        body: tamperedBody,
        contentType: "application/json"
      });
      await fixture.pool.query(
        `UPDATE workspace_model_call_projection_states
            SET canonical_sha256 = $2, canonical_bytes = $3, availability_state = 'current',
                availability_detail = $4::jsonb
          WHERE workspace_id = $1`,
        [scope.workspaceId, tamperedSha256, Buffer.byteLength(tamperedBody, "utf8"), JSON.stringify(availability)]
      );
      const tamperedDetail = await fixture.app.inject({
        method: "GET",
        url: `/api/workspaces/${scope.workspaceId}/trace/model-calls/${captured.id}`
      });
      const tamperedDetailBody = tamperedDetail.json() as {
        record?: unknown;
        availability: { state: string; code?: string };
      };
      expect(tamperedDetail.statusCode).toBe(200);
      expect(tamperedDetailBody.record).toBeUndefined();
      expect(tamperedDetailBody.availability).toMatchObject({
        state: "unavailable",
        code: "canonical_snapshot_record_identity_mismatch"
      });
      expect(JSON.stringify(tamperedDetailBody)).not.toContain("TAMPERED_CANONICAL_OUTPUT");
    }, { useLazyArkSummarizer: true });
  } finally {
    vi.unstubAllGlobals();
  }
});

test("canonical Trace unknown detail is a generic 404 with only workspace-level retention availability", async () => {
  await withSourceImportApi(async (fixture) => {
    const workspaceId = await createWorkspaceViaApi(fixture, "Trace expiry");
    await fixture.pool.query(
      `INSERT INTO workspace_model_call_retention_accumulators (
         workspace_id, expired_count, oldest_expired_started_at, newest_expired_started_at, reason
       ) VALUES ($1, 2, $2, $3, 'retention_expired')`,
      [workspaceId, "2026-06-01T00:00:00.000Z", "2026-06-02T00:00:00.000Z"]
    );

    const response = await fixture.app.inject({
      method: "GET",
      url: `/api/workspaces/${workspaceId}/trace/model-calls/unknown_after_cleanup`
    });
    const body = response.json() as {
      error?: { code?: string; context?: { traceAvailability?: { detail?: { retention?: Record<string, unknown> } } } };
    };
    const serialized = JSON.stringify(body);

    expect(response.statusCode).toBe(404);
    expect(body.error?.code).toBe("WORKSPACE_MODEL_CALL_NOT_FOUND");
    expect(body.error?.context?.traceAvailability?.detail?.retention).toEqual({
      reason: "retention_expired",
      unavailableCount: 2,
      range: {
        oldestStartedAt: "2026-06-01T00:00:00.000Z",
        newestStartedAt: "2026-06-02T00:00:00.000Z"
      }
    });
    expect(serialized).not.toContain("unknown_after_cleanup");
    expect(serialized).not.toContain("retention_expired\"}");
  });
});

test("canonical Trace list binds normalized filters to its cursor and derives pending/stale/failed from the fixed epoch clock", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-12T12:00:00.000Z"));
  const metadata = workspaceModelCallMetadataFixture();
  let projectionSnapshotAt = new Date("2026-07-12T11:59:01.000Z");
  let projectionAvailabilityDetail: Record<string, unknown> = {};
  let retentionAggregate: WorkspaceModelCallRetentionAvailability = { reason: null, unavailableCount: 0 };
  const repository = {
    listWorkspaceModelCallMetadata: vi.fn().mockResolvedValue({ modelCalls: [metadata], hasMore: true }),
    getProjectionReadState: vi.fn(async () => ({
      workspaceId: metadata.workspaceId,
      projectedEpoch: 1,
      desiredEpoch: 2,
      desiredEpochSnapshotAt: projectionSnapshotAt,
      generation: 1,
      availabilityState: "current",
      availabilityDetail: projectionAvailabilityDetail,
      jobStatus: "retryable" as const
    })),
    getWorkspaceModelCallRetentionAggregate: vi.fn(async () => retentionAggregate)
  } as unknown as WorkspaceModelCallRepository;
  const service = new WorkspaceModelCallTraceService({ artifactStore: {} as never, repository, env: {} });
  const filters = {
    workspaceId: metadata.workspaceId,
    status: "succeeded" as const,
    modelRef: metadata.modelRef,
    providerSurfaceId: metadata.providerSurfaceId,
    from: new Date("2026-07-12T10:00:00.000Z"),
    to: new Date("2026-07-12T12:00:00.000Z")
  };

  try {
    const pending = await service.listWorkspaceModelCalls(filters);
    expect(pending.availability).toMatchObject({ state: "pending", detail: { retention: { reason: null, unavailableCount: 0 } } });
    expect(pending.nextCursor).toEqual(expect.any(String));
    expect((repository.listWorkspaceModelCallMetadata as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toMatchObject(filters);
    const cursor = pending.nextCursor;
    if (cursor === undefined) {
      throw new Error("Expected a filter-bound next cursor");
    }

    await expect(service.listWorkspaceModelCalls({ ...filters, cursor })).resolves.toMatchObject({ availability: { state: "pending" } });
    await expect(service.listWorkspaceModelCalls({ ...filters, modelRef: "different-model", cursor })).rejects.toMatchObject({
      statusCode: 400,
      code: "TRACE_CURSOR_FILTER_MISMATCH"
    });

    projectionSnapshotAt = new Date("2026-07-12T11:58:59.000Z");
    await expect(service.listWorkspaceModelCalls(filters)).resolves.toMatchObject({ availability: { state: "stale" } });
    projectionSnapshotAt = new Date("2026-07-12T11:45:00.000Z");
    await expect(service.listWorkspaceModelCalls(filters)).resolves.toMatchObject({ availability: { state: "failed" } });

    // A generation has published its retention gap but cleanup has not yet removed metadata/outbox.
    // List must surface the pending range, then retain the exact body-free aggregate after cleanup clears
    // the transient projection detail. This is deliberately a normal test, never a skipped timing test.
    projectionSnapshotAt = new Date("2026-07-12T11:59:59.000Z");
    projectionAvailabilityDetail = {
      retention: {
        reason: "retention_expired",
        unavailableCount: 1,
        range: { oldestStartedAt: "2026-06-01T00:00:00.000Z", newestStartedAt: "2026-06-01T00:00:00.000Z" }
      }
    };
    await expect(service.listWorkspaceModelCalls(filters)).resolves.toMatchObject({
      availability: {
        detail: { retention: { reason: "retention_expired", unavailableCount: 1 } }
      }
    });
    projectionAvailabilityDetail = {};
    retentionAggregate = {
      reason: "retention_expired",
      unavailableCount: 1,
      range: { oldestStartedAt: "2026-06-01T00:00:00.000Z", newestStartedAt: "2026-06-01T00:00:00.000Z" }
    };
    await expect(service.listWorkspaceModelCalls(filters)).resolves.toMatchObject({
      availability: {
        detail: { retention: { reason: "retention_expired", unavailableCount: 1 } }
      }
    });
  } finally {
    vi.useRealTimers();
  }
});

test("canonical Trace keeps a 48 MiB capacity-warning snapshot readable with typed warning availability", async () => {
  const metadata = workspaceModelCallMetadataFixture({ modelCallId: "wmc_api_warning", workspaceId: "workspace_api_warning" });
  const snapshotAt = new Date("2026-07-12T12:00:00.000Z");
  const { captureState: _captureState, captureFailure: _captureFailure, ...recordMetadata } = metadata;
  expect(_captureState).toBe("payload_ready");
  expect(_captureFailure).toBeUndefined();
  const materializedRecord = materializeCompleteRecordIntegrity({
    schemaVersion: "workspace-model-call-record.v1",
    ...recordMetadata,
    capture: {
      state: "complete",
      completeRecordSha256: "",
      redactionVersion: "model-call-redaction.v1",
      recoveryCopy: { state: "pending" }
    },
    input: { messagesOrStructuredInput: { prompt: "effective input" }, parameters: metadata.parameters },
    output: { response: { output: "effective output" } }
  });
  const record: WorkspaceModelCallRecord = {
    ...materializedRecord,
    capture: { ...materializedRecord.capture, recoveryCopy: { state: "ready", sha256: "warning" } }
  };
  const logicalRecordSha256 = computeWorkspaceModelCallRecordIntegrity(record).logicalRecordSha256;
  const warningDetail = {
    snapshotState: "current",
    code: "trace_snapshot_capacity_warning",
    candidateBytes: 52 * 1024 * 1024,
    warningBytes: 48 * 1024 * 1024,
    limitBytes: 64 * 1024 * 1024,
    retainedCount: 1,
    retention: { reason: null, unavailableCount: 0 }
  };
  const snapshotBody = JSON.stringify({
    schemaVersion: "workspace-model-call-events.snapshot.v1",
    workspaceId: metadata.workspaceId,
    generation: 7,
    consistency: "eventual",
    updatedAt: snapshotAt.toISOString(),
    order: ["startedAt:asc", "modelCallId:asc"],
    availability: warningDetail,
    events: [record]
  });
  const repository = {
    listWorkspaceModelCallMetadata: vi.fn().mockResolvedValue({ modelCalls: [metadata], hasMore: false }),
    getWorkspaceModelCallMetadata: vi.fn().mockResolvedValue(metadata),
    getProjectionReadState: vi.fn().mockResolvedValue({
      workspaceId: metadata.workspaceId,
      projectedEpoch: 7,
      desiredEpoch: 7,
      desiredEpochSnapshotAt: snapshotAt,
      generation: 7,
      canonicalSha256: createHash("sha256").update(snapshotBody, "utf8").digest("hex"),
      canonicalBytes: Buffer.byteLength(snapshotBody, "utf8"),
      availabilityState: "warning",
      availabilityDetail: warningDetail,
      jobStatus: "pending" as const
    }),
    getWorkspaceModelCallReadIntegrity: vi.fn().mockResolvedValue({
      attempt: 1,
      captureSha256: logicalRecordSha256,
      logicalRecordSha256
    }),
    getWorkspaceModelCallRetentionAggregate: vi.fn().mockResolvedValue({ reason: null, unavailableCount: 0 })
  } as unknown as WorkspaceModelCallRepository;
  const artifactRoot = await mkdtemp(join(tmpdir(), "persona-api-warning-snapshot-"));
  const artifactStore = new LocalArtifactStore({ rootDir: artifactRoot });
  try {
    await artifactStore.put({
      key: `${metadata.workspaceId}/trace/events.json`,
      body: snapshotBody,
      contentType: "application/json"
    });
    const service = new WorkspaceModelCallTraceService({ artifactStore, repository, env: {} });

    await expect(service.listWorkspaceModelCalls({ workspaceId: metadata.workspaceId })).resolves.toMatchObject({
      availability: {
        state: "warning",
        code: "trace_snapshot_capacity_warning",
        detail: expect.objectContaining({
          candidateBytes: warningDetail.candidateBytes,
          warningBytes: warningDetail.warningBytes,
          limitBytes: warningDetail.limitBytes,
          retainedCount: warningDetail.retainedCount,
          retention: warningDetail.retention
        })
      }
    });
    await expect(service.getWorkspaceModelCall(metadata.workspaceId, metadata.modelCallId)).resolves.toMatchObject({
      record: { modelCallId: metadata.modelCallId, output: { response: { output: "effective output" } } },
      availability: {
        state: "warning",
        code: "trace_snapshot_capacity_warning",
        detail: expect.objectContaining({
          candidateBytes: warningDetail.candidateBytes,
          warningBytes: warningDetail.warningBytes,
          limitBytes: warningDetail.limitBytes,
          retainedCount: warningDetail.retainedCount,
          retention: warningDetail.retention
        })
      }
    });
  } finally {
    await rm(artifactRoot, { recursive: true, force: true });
  }
});

test("canonical Trace detail returns HTTP 200 without a record when DB generation 2 sees a stale generation 1 body", async () => {
  const metadata = workspaceModelCallMetadataFixture({ modelCallId: "wmc_stale_generation", workspaceId: "workspace_stale_generation" });
  const record = workspaceModelCallRecordFixture(metadata, "1".repeat(64), "STALE_GENERATION_OLD_OUTPUT");
  const service = canonicalTraceServiceFixture({ metadata, record, snapshotGeneration: 1, projectionGeneration: 2 });

  await withApiApp(async (app) => {
    const response = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const body = response.json() as { record?: unknown; availability: { state: string; code?: string } };

    expect(response.statusCode).toBe(200);
    expect(body.record).toBeUndefined();
    expect(body.availability).toMatchObject({ state: "unavailable", code: "canonical_snapshot_generation_mismatch" });
    expect(JSON.stringify(body)).not.toContain("STALE_GENERATION_OLD_OUTPUT");
  }, canonicalTraceAppOptions(service));
});

test("canonical Trace detail rejects an exact-body SHA mismatch without exposing the output", async () => {
  const metadata = workspaceModelCallMetadataFixture({ modelCallId: "wmc_sha_mismatch", workspaceId: "workspace_sha_mismatch" });
  const record = workspaceModelCallRecordFixture(metadata, "2".repeat(64), "SHA_MISMATCH_OUTPUT");
  const service = canonicalTraceServiceFixture({
    metadata,
    record,
    snapshotGeneration: 2,
    projectionGeneration: 2,
    canonicalSha256: "0".repeat(64)
  });

  await withApiApp(async (app) => {
    const response = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const body = response.json() as { record?: unknown; availability: { state: string; code?: string } };

    expect(response.statusCode).toBe(200);
    expect(body.record).toBeUndefined();
    expect(body.availability).toMatchObject({ state: "unavailable", code: "canonical_snapshot_checksum_mismatch" });
    expect(JSON.stringify(body)).not.toContain("SHA_MISMATCH_OUTPUT");
  }, canonicalTraceAppOptions(service));
});

test("canonical Trace detail rejects a same-id immutable DB metadata mismatch without exposing the output", async () => {
  const metadata = workspaceModelCallMetadataFixture({ modelCallId: "wmc_identity_mismatch", workspaceId: "workspace_identity_mismatch" });
  const record = workspaceModelCallRecordFixture(
    { ...metadata, provider: "substituted-provider" },
    "3".repeat(64),
    "IDENTITY_MISMATCH_OUTPUT"
  );
  const service = canonicalTraceServiceFixture({ metadata, record, snapshotGeneration: 3, projectionGeneration: 3 });

  await withApiApp(async (app) => {
    const response = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const body = response.json() as { record?: unknown; availability: { state: string; code?: string } };

    expect(response.statusCode).toBe(200);
    expect(body.record).toBeUndefined();
    expect(body.availability).toMatchObject({ state: "unavailable", code: "canonical_snapshot_record_identity_mismatch" });
    expect(JSON.stringify(body)).not.toContain("IDENTITY_MISMATCH_OUTPUT");
    expect(JSON.stringify(body)).not.toContain("substituted-provider");
  }, canonicalTraceAppOptions(service));
});

test("canonical Trace detail rejects a forged complete-record self label", async () => {
  const metadata = workspaceModelCallMetadataFixture({ modelCallId: "wmc_forged_label", workspaceId: "workspace_forged_label" });
  const validRecord = workspaceModelCallRecordFixture(metadata, "forged-label", "FORGED_LABEL_OUTPUT");
  const record: WorkspaceModelCallRecord = {
    ...validRecord,
    capture: { ...validRecord.capture, completeRecordSha256: `sha256:${"0".repeat(64)}` }
  };
  const service = canonicalTraceServiceFixture({ metadata, record, snapshotGeneration: 3, projectionGeneration: 3 });

  await withApiApp(async (app) => {
    const response = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const body = response.json() as { record?: unknown; availability: { state: string; code?: string } };

    expect(response.statusCode).toBe(200);
    expect(body.record).toBeUndefined();
    expect(body.availability).toMatchObject({ state: "unavailable", code: "canonical_snapshot_record_identity_mismatch" });
    expect(JSON.stringify(body)).not.toContain("FORGED_LABEL_OUTPUT");
  }, canonicalTraceAppOptions(service));
});

test("canonical Trace detail serves a current generation only after all projection and immutable-identity gates match", async () => {
  const metadata = workspaceModelCallMetadataFixture({ modelCallId: "wmc_current_identity", workspaceId: "workspace_current_identity" });
  const record = workspaceModelCallRecordFixture(metadata, "4".repeat(64), "CURRENT_MATCHING_OUTPUT");
  const service = canonicalTraceServiceFixture({ metadata, record, snapshotGeneration: 4, projectionGeneration: 4 });

  await withApiApp(async (app) => {
    const response = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const body = response.json() as { record?: { output?: { response?: unknown } }; availability: { state: string } };

    expect(response.statusCode).toBe(200);
    expect(body.availability.state).toBe("current");
    expect(body.record?.output?.response).toBe("CURRENT_MATCHING_OUTPUT");
  }, canonicalTraceAppOptions(service));
});

test("canonical Trace re-redacts every response branch with secrets learned after persistence", async () => {
  const lateSecret = "late-configured-trace-secret-987";
  const env: Record<string, string | undefined> = {};
  const metadata = workspaceModelCallMetadataFixture({
    modelCallId: "wmc_late_secret",
    workspaceId: "workspace_late_secret",
    status: "failed",
    error: {
      name: "ProviderError",
      code: "UPSTREAM_FAILURE",
      message: `provider retained ${lateSecret}`
    },
    tokenUsage: { inputTokens: 11, cachedInputTokens: 2, outputTokens: 7, reasoningTokens: 3, totalTokens: 18 },
    parameters: { maxOutputTokens: 512 }
  });
  const record = workspaceModelCallRecordFixture(metadata, "5".repeat(64), {
    text: `canonical output retained ${lateSecret}`,
    [`output-${lateSecret}`]: "configured secret was an object key",
    access_tokens: "oauth-access-secret",
    refreshTokens: "oauth-refresh-secret",
    session_tokens: "oauth-session-secret",
    usage: {
      input_tokens: 11,
      output_tokens: 7,
      total_tokens: 18,
      input_tokens_details: { cached_tokens: 2, access_tokens: "nested-oauth-access-secret" }
    }
  });
  const currentService = canonicalTraceServiceFixture({
    metadata,
    record,
    snapshotGeneration: 5,
    projectionGeneration: 5,
    env
  });
  const unavailableDetail = {
    diagnostic: `projection retained ${lateSecret}`,
    [`availability-${lateSecret}`]: "configured secret was an availability key",
    access_tokens: "availability-oauth-access-secret",
    refreshTokens: "availability-oauth-refresh-secret",
    session_tokens: "availability-oauth-session-secret",
    tokenUsage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 }
  };
  const unavailableRepository = {
    listWorkspaceModelCallMetadata: vi.fn().mockResolvedValue({ modelCalls: [metadata], hasMore: false }),
    getWorkspaceModelCallMetadata: vi.fn(async (_workspaceId: string, modelCallId: string) =>
      modelCallId === metadata.modelCallId ? metadata : undefined),
    getProjectionReadState: vi.fn().mockResolvedValue({
      workspaceId: metadata.workspaceId,
      projectedEpoch: 6,
      desiredEpoch: 6,
      desiredEpochSnapshotAt: new Date("2026-07-12T12:00:00.000Z"),
      generation: 6,
      availabilityState: "failed_projection",
      availabilityDetail: unavailableDetail,
      jobStatus: "failed" as const
    }),
    getWorkspaceModelCallRetentionAggregate: vi.fn().mockResolvedValue({ reason: null, unavailableCount: 0 }),
    getWorkspaceModelCallReadIntegrity: vi.fn().mockResolvedValue(undefined)
  } as unknown as WorkspaceModelCallRepository;
  const unavailableService = new WorkspaceModelCallTraceService({
    artifactStore: {} as never,
    repository: unavailableRepository,
    env
  });

  // Both services already exist and the simulated persisted rows/snapshot still contain the value.
  // Adding it to runtime config now must affect every subsequent response envelope.
  env.TEXT_API_KEY = lateSecret;

  await withApiApp(async (app) => {
    const list = await app.inject({ method: "GET", url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls` });
    const detail = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const listBody = list.json() as {
      modelCalls: Array<{ error?: { message?: string }; tokenUsage?: { totalTokens?: number }; parameters: { maxOutputTokens?: number } }>;
    };
    const detailBody = detail.json() as {
      modelCall: { error?: { message?: string }; tokenUsage?: { totalTokens?: number }; parameters: { maxOutputTokens?: number } };
      record?: { output?: { response?: Record<string, unknown> } };
      availability: { state: string; code?: string };
    };

    expect(list.statusCode).toBe(200);
    expect(detail.statusCode).toBe(200);
    expect(JSON.stringify({ listBody, detailBody })).not.toContain(lateSecret);
    expect(listBody.modelCalls[0]?.error?.message).toContain("[REDACTED]");
    expect(listBody.modelCalls[0]?.tokenUsage?.totalTokens).toBe(18);
    expect(listBody.modelCalls[0]?.parameters.maxOutputTokens).toBe(512);
    expect(detailBody.modelCall.tokenUsage?.totalTokens).toBe(18);
    expect(detailBody.modelCall.parameters.maxOutputTokens).toBe(512);
    expect(detailBody.availability).toEqual(expect.objectContaining({ state: "current" }));
    expect(detailBody.availability.code).toBeUndefined();
    expect(detailBody.record?.output?.response).toMatchObject({
      "[REDACTED_KEY_1]": "configured secret was an object key",
      access_tokens: "[REDACTED]",
      refreshTokens: "[REDACTED]",
      session_tokens: "[REDACTED]",
      usage: {
        input_tokens: 11,
        output_tokens: 7,
        total_tokens: 18,
        input_tokens_details: { cached_tokens: 2, access_tokens: "[REDACTED]" }
      }
    });
  }, canonicalTraceAppOptions(currentService));

  await withApiApp(async (app) => {
    const list = await app.inject({ method: "GET", url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls` });
    const unavailable = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/${metadata.modelCallId}`
    });
    const unknown = await app.inject({
      method: "GET",
      url: `/api/workspaces/${metadata.workspaceId}/trace/model-calls/unknown_late_secret`
    });
    const unavailableBody = unavailable.json() as {
      record?: unknown;
      availability: { state: string; code?: string; detail?: Record<string, unknown> };
    };
    const unknownBody = unknown.json() as {
      error?: { context?: { traceAvailability?: { state?: string; code?: string; detail?: Record<string, unknown> } } };
    };
    const serialized = JSON.stringify({ list: list.json(), unavailableBody, unknownBody });

    expect(list.statusCode).toBe(200);
    expect(unavailable.statusCode).toBe(200);
    expect(unavailableBody.record).toBeUndefined();
    expect(unavailableBody.availability).toEqual(expect.objectContaining({ state: "failed", code: "failed_projection" }));
    expect(unavailableBody.availability.detail).toMatchObject({
      "[REDACTED_KEY_1]": "configured secret was an availability key",
      diagnostic: "projection retained [REDACTED]",
      access_tokens: "[REDACTED]",
      refreshTokens: "[REDACTED]",
      session_tokens: "[REDACTED]",
      tokenUsage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 }
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknownBody.error?.context?.traceAvailability).toEqual(expect.objectContaining({ state: "failed", code: "failed_projection" }));
    expect(unknownBody.error?.context?.traceAvailability?.detail).toMatchObject({
      "[REDACTED_KEY_1]": "configured secret was an availability key",
      diagnostic: "projection retained [REDACTED]",
      access_tokens: "[REDACTED]"
    });
    expect(serialized).not.toContain(lateSecret);
    for (const oauthSecret of [
      "availability-oauth-access-secret",
      "availability-oauth-refresh-secret",
      "availability-oauth-session-secret"
    ]) {
      expect(serialized).not.toContain(oauthSecret);
    }
  }, canonicalTraceAppOptions(unavailableService));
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

test("retired mixed Trace routes are not registered", async () => {
  await withSourceImportApi(async (fixture) => {
    const legacyPaths = [
      "/api/workspaces/workspace_legacy/trace",
      "/api/workspaces/workspace_legacy/trace/profile-build/run_legacy",
      "/api/workspaces/workspace_legacy/trace/chat/session_legacy",
      "/api/workspaces/workspace_legacy/trace/chat/session_legacy/message_legacy",
      "/api/workspaces/workspace_legacy/trace/chat/session_legacy/message_legacy/model-calls",
      "/api/workspaces/workspace_legacy/trace/chat/session_legacy/message_legacy/model-calls/call_legacy"
    ];

    for (const url of legacyPaths) {
      const response = await fixture.app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(404);
    }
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

// The S2 handoff is deliberately detached from the provider response path. Poll the real isolated-schema
// DB instead of making route success depend on capture latency, then prove the event and complete outbox
// body both arrived before fixture cleanup.
async function waitForWorkspaceModelCallCapture(pool: Pool, workspaceId: string): Promise<{
  id: string;
  origin: Record<string, unknown>;
  provider_surface_id: string;
  prompt_template_id: string;
  status: string;
  logical_record: Record<string, unknown>;
  logical_record_sha256: string;
}> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const result = await pool.query<{
      id: string;
      origin: Record<string, unknown>;
      provider_surface_id: string;
      prompt_template_id: string;
      status: string;
      logical_record: Record<string, unknown>;
      logical_record_sha256: string;
    }>(
      `SELECT event.id, event.origin, event.provider_surface_id, event.prompt_template_id, event.status,
              outbox.logical_record, outbox.logical_record_sha256
         FROM workspace_model_call_events event
         JOIN workspace_model_call_capture_outbox outbox ON outbox.model_call_id = event.id
        WHERE event.workspace_id = $1
        ORDER BY event.started_at ASC, event.id ASC`,
      [workspaceId]
    );
    const captured = result.rows[0];
    if (captured !== undefined) {
      return captured;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }

  throw new Error("Timed out waiting for the detached workspace model-call capture.");
}

// Minimal complete metadata fixture for API-only projection/cursor contract tests. It intentionally has
// no object key or recovery fields because those must never cross the list boundary.
function workspaceModelCallMetadataFixture(overrides: Partial<WorkspaceModelCallMetadata> = {}): WorkspaceModelCallMetadata {
  return {
    modelCallId: "wmc_api_cursor",
    workspaceId: "workspace_api_cursor",
    origin: { kind: "profile_build.extraction", profileBuildRunId: "run_api_cursor", attempt: 1 },
    provider: "ark",
    modelRef: "endpoint_api_cursor",
    endpointPath: "/api/v3/responses",
    providerSurfaceId: "profile.extract.section_signals.emit.v1",
    promptTemplateId: "prompt.profile.extract.v1",
    promptVersion: "v1",
    contentHash: "sha256:api-cursor",
    experimentArm: "baseline",
    promptContractId: "profile.extract.contract.v1",
    supplyLayoutId: "profile.extract.supply.v1",
    responseSchemaId: "profile.extract.schema.v1",
    policyVersion: "policy.v1",
    startedAt: "2026-07-12T11:00:00.000Z",
    completedAt: "2026-07-12T11:00:00.042Z",
    durationMs: 42,
    status: "succeeded",
    captureState: "payload_ready",
    parameters: {},
    ...overrides
  };
}

function workspaceModelCallRecordFixture(
  metadata: WorkspaceModelCallMetadata,
  _legacyHashSeed: string,
  response: unknown
): WorkspaceModelCallRecord {
  const { captureState: _captureState, captureFailure: _captureFailure, ...immutableMetadata } = metadata;
  const materialized = materializeCompleteRecordIntegrity({
    schemaVersion: "workspace-model-call-record.v1",
    ...immutableMetadata,
    capture: {
      state: "complete",
      completeRecordSha256: "",
      redactionVersion: "model-call-redaction.v1",
      recoveryCopy: { state: "pending" }
    },
    input: {
      messagesOrStructuredInput: { prompt: "effective input" },
      parameters: metadata.parameters
    },
    output: { response }
  });
  return {
    ...materialized,
    capture: {
      ...materialized.capture,
      recoveryCopy: { state: "ready", sha256: computeWorkspaceModelCallRecordIntegrity(materialized).logicalRecordSha256 }
    }
  };
}

function canonicalTraceServiceFixture(input: {
  metadata: WorkspaceModelCallMetadata;
  record: WorkspaceModelCallRecord;
  snapshotGeneration: number;
  projectionGeneration: number;
  canonicalSha256?: string;
  env?: Record<string, string | undefined>;
}): WorkspaceModelCallTraceService {
  const snapshotAt = new Date("2026-07-12T12:00:00.000Z");
  const availability = { snapshotState: "current", retention: { reason: null, unavailableCount: 0 } };
  const snapshotBody = JSON.stringify({
    schemaVersion: "workspace-model-call-events.snapshot.v1",
    workspaceId: input.metadata.workspaceId,
    generation: input.snapshotGeneration,
    consistency: "eventual",
    updatedAt: snapshotAt.toISOString(),
    order: ["startedAt:asc", "modelCallId:asc"],
    availability,
    events: [input.record]
  });
  const logicalRecordSha256 = computeWorkspaceModelCallRecordIntegrity(input.record).logicalRecordSha256;
  const repository = {
    listWorkspaceModelCallMetadata: vi.fn().mockResolvedValue({ modelCalls: [input.metadata], hasMore: false }),
    getWorkspaceModelCallMetadata: vi.fn().mockResolvedValue(input.metadata),
    getProjectionReadState: vi.fn().mockResolvedValue({
      workspaceId: input.metadata.workspaceId,
      projectedEpoch: input.projectionGeneration,
      desiredEpoch: input.projectionGeneration,
      desiredEpochSnapshotAt: snapshotAt,
      generation: input.projectionGeneration,
      canonicalSha256: input.canonicalSha256 ?? createHash("sha256").update(snapshotBody, "utf8").digest("hex"),
      canonicalBytes: Buffer.byteLength(snapshotBody, "utf8"),
      availabilityState: "current",
      availabilityDetail: availability,
      jobStatus: "pending" as const
    }),
    getWorkspaceModelCallRetentionAggregate: vi.fn().mockResolvedValue({ reason: null, unavailableCount: 0 }),
    getWorkspaceModelCallReadIntegrity: vi.fn().mockResolvedValue({
      attempt: input.metadata.origin.attempt ?? 1,
      captureSha256: logicalRecordSha256,
      logicalRecordSha256
    })
  } as unknown as WorkspaceModelCallRepository;
  return new WorkspaceModelCallTraceService({
    artifactStore: {
      get: vi.fn().mockResolvedValue({ body: Buffer.from(snapshotBody, "utf8") })
    } as never,
    repository,
    env: input.env ?? {}
  });
}

function canonicalTraceAppOptions(service: WorkspaceModelCallTraceService): CreateApiAppOptions {
  return {
    workspaceModelCallTraceService: service,
    workspaceService: {
      getWorkspaceOwnerId: vi.fn().mockResolvedValue("user_service_eval")
    } as unknown as WorkspaceService
  };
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
