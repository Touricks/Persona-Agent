// Runtime dependency factory for the PersonaMemory API server.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import {
  AgentChatTranscriptImportRepository,
  createWorkspaceModelCallCaptureCoordinator,
  type ChatSessionSummarizer,
  ProfileBuildRepository,
  ProfilePreviewRepository,
  PersonaChatTraceRepository,
  RoleRepository,
  SessionRepository,
  SourceImportRepository,
  TransferRepository,
  UserRepository,
  WorkerHeartbeatRepository,
  type WorkspaceModelCallCaptureCoordinator,
  WorkspaceModelCallRepository,
  WorkspaceRepository
} from "@persona-memory/db";
import { resolvePersonaRagEnv } from "@persona-memory/embedding";
import {
  loadLocalArtifactStoreConfig,
  loadS3ArtifactStoreConfig,
  LocalArtifactStore,
  resolveArtifactStoreDriver,
  S3ArtifactStore,
  type ArtifactStore
} from "@persona-memory/object-store";
import type { SystemReadinessCheck } from "./routes/system";
import { AgentChatTranscriptImportService } from "./agent-chat-transcript-import-service";
import { AuthService } from "./auth-service";
import { ProfileBuildService } from "./profile-build-service";
import { startProfileBuildRunSweeper } from "./profile-build-run-sweeper";
import { PersonaChatService } from "./persona-chat-service";
import { ProfilePreviewService } from "./profile-preview-service";
import { RoleBindingService } from "./role-binding-service";
import { SourceImportService } from "./source-import-service";
import { WorkspaceModelCallTraceService } from "./workspace-model-call-trace-service";
import { TraceObjectStoreCanary, TraceReadinessService } from "./trace-readiness";
import { TransferService } from "./transfer-service";
import { WorkspaceService } from "./workspace-service";

type Env = Record<string, string | undefined>;

const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const defaultAuthSessionJwtSecret = "persona-memory-local-dev-only-auth-session-secret";

// Task 086 D9: profile build run lifecycle guard timings (API process). Repository methods stay
// env-free — these API-level knobs are resolved here and injected downstream.
const defaultProfileBuildQueuedTimeoutMs = 120_000;
const defaultProfileBuildSweepIntervalMs = 30_000;
const defaultWorkerHealthFreshnessMs = 45_000;

export interface CreateApiRuntimeServicesOptions {
  env?: Env;
  pool?: Pool;
  artifactStore?: ArtifactStore;
  // E5: injectable session summarizer boundary (tests inject stubs; default is the lazy Ark
  // provider so API startup does not require TEXT_* until the first import call).
  chatSessionSummarizer?: ChatSessionSummarizer;
}

export interface ApiRuntimeServices {
  agentChatTranscriptImportService: AgentChatTranscriptImportService;
  authService: AuthService;
  serviceAccountToken: string | undefined;
  profileBuildService: ProfileBuildService;
  personaChatService: PersonaChatService;
  profilePreviewService: ProfilePreviewService;
  roleBindingService: RoleBindingService;
  sourceImportService: SourceImportService;
  workspaceModelCallTraceService: WorkspaceModelCallTraceService;
  transferService: TransferService;
  workspaceService: WorkspaceService;
  // Exposed so the server bootstrap can await artifactStore.ensureBucket?.() before listening.
  artifactStore: ArtifactStore;
  readinessChecks: readonly SystemReadinessCheck[];
  readinessProvider: TraceReadinessService;
  close(): Promise<void>;
}

export interface LoadEnvLocalOptions {
  cwd?: string;
  env?: Env;
}

// Loads .env.local into the provided environment without overriding existing values.
export function loadEnvLocal(options: LoadEnvLocalOptions = {}): void {
  const env = options.env ?? process.env;
  const envPath = findEnvLocalPath(options.cwd ?? process.cwd());

  if (envPath === undefined) {
    return;
  }

  for (const rawLine of readFileSync(envPath, "utf8").split(/\r?\n/u)) {
    const parsedLine = parseEnvLine(rawLine);
    if (parsedLine === undefined) {
      continue;
    }

    const [key, value] = parsedLine;
    if (env[key] === undefined) {
      env[key] = value;
    }
  }
}

// Creates the real API services used by the network server.
export function createApiRuntimeServices(options: CreateApiRuntimeServicesOptions = {}): ApiRuntimeServices {
  const env = options.env ?? process.env;
  const pool = options.pool ?? new Pool({ connectionString: databaseUrlFromEnv(env) });
  const artifactStore = options.artifactStore ?? createRuntimeArtifactStore(env);
  const authService = new AuthService({
    userRepository: new UserRepository(pool),
    sessionRepository: new SessionRepository(pool),
    jwtSecret: new TextEncoder().encode(env.AUTH_SESSION_JWT_SECRET ?? defaultAuthSessionJwtSecret)
  });
  const workspaceService = new WorkspaceService({
    workspaceRepository: new WorkspaceRepository(pool)
  });
  const sourceImportService = new SourceImportService({
    repository: new SourceImportRepository(pool),
    workspaceService,
    artifactStore
  });
  const roleBindingService = new RoleBindingService({
    roleRepository: new RoleRepository(pool),
    artifactStore,
    workspaceService
  });
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const workerHeartbeatRepository = new WorkerHeartbeatRepository(pool);
  const profileBuildQueuedTimeoutMs = parsePositiveIntegerEnv(
    env,
    "PROFILE_BUILD_QUEUED_TIMEOUT_MS",
    defaultProfileBuildQueuedTimeoutMs
  );
  const profileBuildSweepIntervalMs = parsePositiveIntegerEnv(
    env,
    "PROFILE_BUILD_SWEEP_INTERVAL_MS",
    defaultProfileBuildSweepIntervalMs
  );
  const workerHealthFreshnessMs = parsePositiveIntegerEnv(env, "WORKER_HEALTH_FRESHNESS_MS", defaultWorkerHealthFreshnessMs);
  const profileBuildService = new ProfileBuildService({
    profileBuildRepository,
    workerHeartbeatRepository,
    queuedTimeoutMs: profileBuildQueuedTimeoutMs,
    heartbeatFreshnessMs: workerHealthFreshnessMs
  });
  // Task 086 D1: resident sweeper converges zombie runs without a browser present; runs a first sweep on start.
  const profileBuildRunSweeper = startProfileBuildRunSweeper({
    profileBuildRepository,
    intervalMs: profileBuildSweepIntervalMs,
    queuedTimeoutMs: profileBuildQueuedTimeoutMs,
    heartbeatFreshnessMs: workerHealthFreshnessMs
  });
  const profilePreviewService = new ProfilePreviewService({
    profileBuildRepository,
    profilePreviewRepository: new ProfilePreviewRepository(pool)
  });
  const personaChatService = new PersonaChatService({
    personaChatTraceRepository: new PersonaChatTraceRepository(pool),
    profilePreviewService
  });
  // The API-owned summary provider dispatches a real workspace model call. It must use the same S2
  // DB/outbox capture coordinator as worker-owned calls; otherwise the lazy provider would silently
  // observe an active AsyncLocalStorage context but discard its terminal transport handoff.
  const workspaceModelCallCoordinator = createWorkspaceModelCallCaptureCoordinator({
    repository: new WorkspaceModelCallRepository(pool),
    env
  });
  const agentChatTranscriptImportService = new AgentChatTranscriptImportService({
    agentChatTranscriptImportRepository: new AgentChatTranscriptImportRepository(pool, {
      chatSessionSummarizer: options.chatSessionSummarizer ?? createLazyArkChatSessionSummarizer(env, workspaceModelCallCoordinator)
    })
  });
  const workspaceModelCallTraceService = new WorkspaceModelCallTraceService({
    artifactStore,
    repository: new WorkspaceModelCallRepository(pool),
    env
  });
  const traceCanary = new TraceObjectStoreCanary(artifactStore);
  traceCanary.start();
  const traceReadinessService = new TraceReadinessService({
    canary: traceCanary,
    database: pool,
    workerHeartbeatRepository
  });
  const transferService = new TransferService({
    transferRepository: new TransferRepository(pool),
    workspaceService,
    // ADR-020 Q6 degrade semantics: absent EMBEDDING_*/QDRANT_URL never blocks imports — the
    // transaction skips the outbox row and responses carry embeddingIndexing="unavailable".
    embeddingConfigured: resolvePersonaRagEnv(process.cwd(), env as NodeJS.ProcessEnv) !== undefined
  });

  return {
    agentChatTranscriptImportService,
    authService,
    serviceAccountToken: env.EVAL_HARNESS_SERVICE_TOKEN,
    profileBuildService,
    personaChatService,
    profilePreviewService,
    roleBindingService,
    sourceImportService,
    workspaceModelCallTraceService,
    transferService,
    workspaceService,
    artifactStore,
    readinessProvider: traceReadinessService,
    readinessChecks: [
      {
        name: "postgres-user-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-session-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-workspace-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-source-import-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-role-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-profile-build-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-worker-heartbeat-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "profile-build-run-sweeper",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-profile-preview-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-persona-chat-trace-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-agent-chat-transcript-import-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "postgres-workspace-model-call-repository",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: artifactStoreReadinessName(artifactStore),
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "auth-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "workspace-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "source-import-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "role-binding-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "profile-build-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "profile-preview-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "persona-chat-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "agent-chat-transcript-import-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "workspace-model-call-trace-service",
        status: "ready",
        source: "runtime-dependency"
      },
      {
        name: "transfer-service",
        status: "ready",
        source: "runtime-dependency"
      }
    ],
    close: async () => {
      // Stop the sweeper interval before ending the pool so no reconcile runs against a closed pool.
      profileBuildRunSweeper.stop();
      traceCanary.stop();

      if (options.pool === undefined) {
        await pool.end();
      }

      if (options.artifactStore === undefined) {
        destroyArtifactStore(artifactStore);
      }
    }
  };
}

// Finds the closest repo-local .env.local path used by API runtime commands.
function findEnvLocalPath(cwd: string): string | undefined {
  const candidates = [join(cwd, ".env.local"), join(cwd, "../../.env.local")];

  return candidates.find((candidate) => existsSync(candidate));
}

// Parses one .env line and ignores comments, blanks, and malformed keys.
function parseEnvLine(rawLine: string): [string, string] | undefined {
  const line = rawLine.trim();
  if (line.length === 0 || line.startsWith("#")) {
    return undefined;
  }

  const equalsIndex = line.indexOf("=");
  if (equalsIndex <= 0) {
    return undefined;
  }

  const key = line.slice(0, equalsIndex).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(key)) {
    return undefined;
  }

  return [key, stripEnvValueQuotes(line.slice(equalsIndex + 1).trim())];
}

// Removes matching single or double quotes around a .env value.
function stripEnvValueQuotes(value: string): string {
  const first = value.at(0);
  const last = value.at(-1);

  if ((first === "\"" && last === "\"") || (first === "'" && last === "'")) {
    return value.slice(1, -1);
  }

  return value;
}

// Resolves the Postgres connection string used by runtime repositories.
function databaseUrlFromEnv(env: Env): string {
  return env.DATABASE_URL ?? defaultDatabaseUrl;
}

// Reads a positive-integer millisecond env value, falling back to the default when unset/blank and
// throwing on non-numeric or non-positive input (task 086 D9: invalid config fails fast, not silently).
function parsePositiveIntegerEnv(env: Env, key: string, defaultValue: number): number {
  const raw = env[key];
  if (raw === undefined) {
    return defaultValue;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return defaultValue;
  }

  if (!/^\d+$/u.test(trimmed) || Number.parseInt(trimmed, 10) <= 0) {
    throw new Error(`Invalid ${key} '${raw}'. Expected a positive integer number of milliseconds.`);
  }

  return Number.parseInt(trimmed, 10);
}

// Creates the configured ArtifactStore from the explicit ARTIFACT_STORE_DRIVER switch,
// without falling back to in-memory storage.
function createRuntimeArtifactStore(env: Env): ArtifactStore {
  if (resolveArtifactStoreDriver(env) === "s3") {
    return new S3ArtifactStore(loadS3ArtifactStoreConfig(env));
  }

  return new LocalArtifactStore(loadLocalArtifactStoreConfig(env));
}

// Names the runtime artifact dependency exposed in readiness diagnostics.
function artifactStoreReadinessName(artifactStore: ArtifactStore): string {
  if (artifactStore instanceof S3ArtifactStore) {
    return "s3-artifact-store";
  }

  if (artifactStore instanceof LocalArtifactStore) {
    return "local-artifact-store";
  }

  return "artifact-store";
}

// Releases SDK resources for stores that own network clients.
function destroyArtifactStore(artifactStore: ArtifactStore): void {
  const destroyableStore = artifactStore as { destroy?: () => void };
  if (typeof destroyableStore.destroy === "function") {
    destroyableStore.destroy();
  }
}

// E5: lazily constructs the Ark session summarizer on first use so missing TEXT_* config fails the
// import call with a typed error instead of blocking API startup (no silent mock fallback).
function createLazyArkChatSessionSummarizer(
  env: Env,
  coordinator: WorkspaceModelCallCaptureCoordinator
): ChatSessionSummarizer {
  let delegate: ChatSessionSummarizer | undefined;
  return {
    async summarizeChatSession(input) {
      if (delegate === undefined) {
        const { ArkChatSessionSummarizeProvider, createWorkspaceModelCallHandoffHook, loadTextProviderConfig } = await import("@persona-memory/ai/client");
        delegate = new ArkChatSessionSummarizeProvider(loadTextProviderConfig(env), {
          onCall: createWorkspaceModelCallHandoffHook(coordinator)
        });
      }
      return delegate.summarizeChatSession(input);
    }
  };
}
