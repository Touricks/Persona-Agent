// Local development Worker process for implemented PersonaMemory BullMQ queues.
import { Pool } from "pg";
import { createArkResponsesChatModel, PersonaChatOrchestrator, type PersonaChatRuntime } from "@persona-memory/deepagent-runtime";
import {
  AgentChatTranscriptImportRepository,
  PersonaChatReadRepository,
  PersonaChatTraceRepository,
  ProfileBuildRepository,
  WorkerHeartbeatRepository
} from "@persona-memory/db";
import { BullMqTaskClient } from "./bullmq-task-client";
import { buildWorkerHeartbeatId, startWorkerHeartbeat, type WorkerHeartbeatHandle } from "./worker-heartbeat";
import { loadEnvLocal } from "./env";
import { handleAgentChatTranscriptImportTask } from "./agent-chat-transcript-import-handler";
import { handleChatResponseTask } from "./chat-response-handler";
import { handlePersonaEmbeddingTask } from "./persona-embedding-handler";
import { handleProfileBuildTask } from "./profile-build-handler";
import { loadProfileBuildSectionConcurrency, type ProfileBuildRuntime } from "./profile-section-extraction-service";
import { loadTextProviderConfig, ResponsesProfileExtractionProvider } from "./profile-extraction-provider";
import { ResponsesProfileMergeProvider } from "./profile-merge-provider";
import type { ProfileMergeRuntime } from "./profile-merge-service";
import { ResponsesPersonaChatReplyProvider } from "./persona-chat-reply-provider";
import { publishPendingOutbox } from "./outbox-publisher";
import { QueueOutboxRepository } from "./outbox-repository";
import { loadRedisRuntimeConfig } from "./redis-config";
import { WorkerRunRepository } from "./worker-run-repository";
import { createQueueWorker, exhaustionFailureCode } from "./worker-runtime";
import { createPersonaEmbeddingIndexer } from "./persona-embedding-indexer";
import { createPersonaMemoryRagSearcher, isPersonaChatRagEnabled } from "@persona-memory/embedding";
import { ArkChatSessionSummarizeProvider } from "@persona-memory/ai/client";

const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";

// Queues this worker process actually registers below; the heartbeat advertises exactly these so the
// API health gate's `queues ? 'profile-build'` membership check stays in sync with what runs here.
const registeredQueueNames = ["profile-build", "chat-transcript-import", "chat-response", "persona-embedding"] as const;

interface WorkerRuntimeHandles {
  pool: Pool;
  taskClient: BullMqTaskClient;
  workers: Array<{ close(): Promise<void> }>;
  interval: NodeJS.Timeout;
  heartbeat: WorkerHeartbeatHandle;
}

// Starts the local worker process for implemented queues and outbox publication.
export async function startDevWorker(): Promise<WorkerRuntimeHandles> {
  loadEnvLocal();
  assertLangChainTracingDisabled();
  const redisConfig = loadRedisRuntimeConfig();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? defaultDatabaseUrl });
  const taskClient = new BullMqTaskClient(redisConfig);
  const workerRunRepository = new WorkerRunRepository(pool);
  const profileBuildRepository = new ProfileBuildRepository(pool);
  const workerHeartbeatRepository = new WorkerHeartbeatRepository(pool);
  const workerId = buildWorkerHeartbeatId();
  const heartbeatIntervalMs = loadPositiveIntEnv(process.env, "WORKER_HEARTBEAT_INTERVAL_MS", 15_000);
  const runLeaseRenewMs = loadPositiveIntEnv(process.env, "WORKER_RUN_LEASE_RENEW_MS", 30_000);
  const runLeaseTtlMs = loadPositiveIntEnv(process.env, "WORKER_RUN_LEASE_TTL_MS", 180_000);
  const textProviderConfig = loadTextProviderConfig();
  const profileExtractionProvider = new ResponsesProfileExtractionProvider(textProviderConfig);
  const profileBuildRuntime = loadProfileBuildRuntime();
  const profileBuildSectionConcurrency = loadProfileBuildSectionConcurrency();
  const profileMergeRuntime = loadProfileMergeRuntime();
  const profileMergeProvider = profileMergeRuntime === "llm" ? new ResponsesProfileMergeProvider(textProviderConfig) : undefined;
  // ADR-018/E4: undefined when EMBEDDING_*/QDRANT_URL are absent — builds then record a pending
  // embedding-index summary and the backfill CLI reconciles later; never mocked.
  const personaEmbeddingIndexer = createPersonaEmbeddingIndexer(process.cwd());
  const personaChatRepository = new PersonaChatTraceRepository(pool);
  // ADR-018/E4: the RAG searcher is attached ONLY when PERSONA_CHAT_RAG=on and the embedding
  // runtime is configured; otherwise the read repository keeps the E3 branches byte-identical.
  const personaMemoryRagSearcher = isPersonaChatRagEnabled(process.cwd()) ? createPersonaMemoryRagSearcher(process.cwd()) : undefined;
  const personaChatReadRepository = new PersonaChatReadRepository(pool, {
    ...(personaMemoryRagSearcher === undefined ? {} : { ragSearcher: personaMemoryRagSearcher })
  });
  const personaChatReplyProvider = new ResponsesPersonaChatReplyProvider(textProviderConfig);
  const personaChatRuntime = loadPersonaChatRuntime();
  // 087 D4 thinking split: the two langchain runtimes get independent model instances. The chat model
  // keeps the client default (thinking disabled) so the retrieval loop stays unchanged; the profile-build
  // model enables thinking (thinkingDisabled:false) for the extraction loop. The capability probe path is
  // unaffected (it always runs thinking-disabled inside the client).
  const personaChatLangChainModel = personaChatRuntime === "langchain" ? createArkResponsesChatModel(textProviderConfig) : undefined;
  await personaChatLangChainModel?.ensureFunctionCallingAvailable();
  const profileBuildLangChainModel =
    profileBuildRuntime === "langchain" ? createArkResponsesChatModel(textProviderConfig, { thinkingDisabled: false }) : undefined;
  await profileBuildLangChainModel?.ensureFunctionCallingAvailable();
  const personaChatOrchestrator = new PersonaChatOrchestrator({
    profileReader: personaChatReadRepository,
    provider: personaChatReplyProvider,
    repository: personaChatRepository,
    runtime: personaChatRuntime,
    ...(personaChatLangChainModel === undefined ? {} : { langchainModel: personaChatLangChainModel })
  });
  const chatImportRepository = new AgentChatTranscriptImportRepository(pool, {
    // E5: real Ark summarizer — import fails typed (retryable) when TEXT_* is unhealthy, never mocks.
    chatSessionSummarizer: new ArkChatSessionSummarizeProvider(textProviderConfig)
  });
  const outboxRepository = new QueueOutboxRepository(pool);

  const workers = [
    createQueueWorker({
      config: redisConfig,
      queueName: "profile-build",
      workerRunRepository,
      handler: async (task, job) => {
        await handleProfileBuildTask({
          repository: profileBuildRepository,
          provider: profileExtractionProvider,
          task,
          ...(personaEmbeddingIndexer === undefined ? {} : { embeddingIndexer: personaEmbeddingIndexer }),
          buildRuntime: profileBuildRuntime,
          ...(profileBuildLangChainModel === undefined ? {} : { buildLangchainModel: profileBuildLangChainModel }),
          sectionConcurrency: profileBuildSectionConcurrency,
          attemptContext: { attemptsMade: job.attemptsMade, maxAttempts: job.opts.attempts ?? 1 },
          ...(profileMergeProvider === undefined ? {} : { mergeProvider: profileMergeProvider }),
          mergeRuntime: profileMergeRuntime,
          lease: { ttlMs: runLeaseTtlMs, renewMs: runLeaseRenewMs, owner: workerId }
        });
      },
      onJobExhausted: async ({ task, error }) => {
        if (task.jobName !== "start_profile_build") {
          return;
        }
        const failureCode = exhaustionFailureCode(error);
        const failedRun = await profileBuildRepository.markProfileBuildRunFailed({
          workspaceId: task.payload.workspaceId,
          profileBuildRunId: task.payload.profileBuildRunId,
          failureCode
        });
        if (failedRun !== undefined) {
          console.log(JSON.stringify({ event: "profile_build_marked_failed", profileBuildRunId: failedRun.id, failureCode }));
        }
      }
    }),
    createQueueWorker({
      config: redisConfig,
      queueName: "chat-transcript-import",
      workerRunRepository,
      handler: async (task) => {
        await handleAgentChatTranscriptImportTask({ repository: chatImportRepository, task });
      }
    }),
    createQueueWorker({
      config: redisConfig,
      queueName: "chat-response",
      workerRunRepository,
      handler: async (task) => {
        await handleChatResponseTask({ orchestrator: personaChatOrchestrator, task });
      },
      onJobExhausted: async ({ task, jobId, error }) => {
        if (task.jobName !== "generate_persona_chat_reply") {
          return;
        }
        const failureCode = exhaustionFailureCode(error);
        await outboxRepository.markFailedFinalByJobId(task.payload.workspaceId, jobId, failureCode);
        console.log(JSON.stringify({ event: "chat_reply_marked_failed", jobId, failureCode }));
      }
    }),
    // Transfer async embedding chain (ADR-020 Q6): re-index imported commits; exhausted jobs mark
    // their outbox row failed_final and the backfill CLI is the operator-level backstop.
    createQueueWorker({
      config: redisConfig,
      queueName: "persona-embedding",
      workerRunRepository,
      handler: async (task) => {
        await handlePersonaEmbeddingTask({ pool, indexer: personaEmbeddingIndexer, task });
      },
      onJobExhausted: async ({ task, jobId, error }) => {
        if (task.jobName !== "index_persona_embeddings") {
          return;
        }
        const failureCode = exhaustionFailureCode(error);
        await outboxRepository.markFailedFinalByJobId(task.payload.workspaceId, jobId, failureCode);
        console.log(JSON.stringify({ event: "persona_embedding_marked_failed", jobId, failureCode }));
      }
    })
  ];

  await Promise.all(workers.map((worker) => worker.waitUntilReady()));

  const interval = startOutboxPublisher(outboxRepository, taskClient);
  await publishOnce(outboxRepository, taskClient);

  // Write the first worker heartbeat before advertising readiness so the API health gate can observe a
  // fresh liveness row the moment this process is up.
  const heartbeat = await startWorkerHeartbeat({
    repository: workerHeartbeatRepository,
    taskClient,
    workerId,
    workerName: "persona-memory-worker",
    queues: registeredQueueNames,
    intervalMs: heartbeatIntervalMs
  });

  console.log(
    JSON.stringify({
      status: "ready",
      service: "persona-memory-worker",
      personaChatRuntime,
      profileBuildRuntime,
      profileBuildSectionConcurrency,
      queues: [...registeredQueueNames],
      outboxPublisher: "enabled",
      heartbeat: "enabled"
    })
  );

  return {
    pool,
    taskClient,
    workers,
    interval,
    heartbeat
  };
}

// Loads the Persona Chat runtime switch; langchain is the current default and PERSONA_CHAT_RUNTIME=fixed is the kill switch.
export function loadPersonaChatRuntime(env: Record<string, string | undefined> = process.env): PersonaChatRuntime {
  const value = env.PERSONA_CHAT_RUNTIME ?? "langchain";
  if (value === "fixed" || value === "langchain") {
    return value;
  }

  throw new Error(`Invalid PERSONA_CHAT_RUNTIME '${value}'. Expected fixed or langchain.`);
}

// Loads the Profile Build extraction runtime switch; fixed stays the default until the B5 agentic
// runtime passes its kill criterion (§0 stance 3: permanent deterministic fallback).
export function loadProfileBuildRuntime(env: Record<string, string | undefined> = process.env): ProfileBuildRuntime {
  const value = env.PROFILE_BUILD_RUNTIME ?? "fixed";
  if (value === "fixed" || value === "langchain") {
    return value;
  }

  throw new Error(`Invalid PROFILE_BUILD_RUNTIME '${value}'. Expected fixed or langchain.`);
}

// Loads the Profile Merge runtime selection with LLM decisions as the product default.
export function loadProfileMergeRuntime(env: Record<string, string | undefined> = process.env): ProfileMergeRuntime {
  const value = env.PROFILE_MERGE_RUNTIME ?? "llm";
  if (value === "llm" || value === "deterministic") {
    return value;
  }

  throw new Error(`Invalid PROFILE_MERGE_RUNTIME '${value}'. Expected llm or deterministic.`);
}

// Parses a positive-integer millisecond env setting (task 086 heartbeat/lease timings), failing startup
// on non-integer or non-positive values instead of silently degrading — mirrors the runtime-switch loaders
// above that reject invalid values rather than falling back.
export function loadPositiveIntEnv(env: Record<string, string | undefined>, name: string, defaultValue: number): number {
  const raw = env[name];
  if (raw === undefined || raw.length === 0) {
    return defaultValue;
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${name} '${raw}'. Expected a positive integer number of milliseconds.`);
  }

  return parsed;
}

// Enforces ADR-010: LangSmith/LangChain tracing is not product truth.
export function assertLangChainTracingDisabled(env: Record<string, string | undefined> = process.env): void {
  if (env.LANGCHAIN_TRACING_V2 !== undefined && env.LANGCHAIN_TRACING_V2.length > 0) {
    throw new Error("LANGCHAIN_TRACING_V2 must be unset for Persona Chat worker runtime.");
  }
}

// Starts the periodic durable outbox publisher loop.
function startOutboxPublisher(outboxRepository: QueueOutboxRepository, taskClient: BullMqTaskClient): NodeJS.Timeout {
  const intervalMs = Number.parseInt(process.env.WORKER_OUTBOX_POLL_MS ?? "5000", 10);
  let publishing = false;

  return setInterval(() => {
    if (publishing) {
      return;
    }

    publishing = true;
    void publishOnce(outboxRepository, taskClient).finally(() => {
      publishing = false;
    });
  }, intervalMs);
}

// Publishes one batch of pending queue outbox rows.
async function publishOnce(outboxRepository: QueueOutboxRepository, taskClient: BullMqTaskClient): Promise<void> {
  const result = await publishPendingOutbox({
    repository: outboxRepository,
    taskClient,
    batchSize: Number.parseInt(process.env.WORKER_OUTBOX_BATCH_SIZE ?? "25", 10)
  });

  if (result.claimed > 0) {
    console.log(JSON.stringify({ event: "outbox_published", ...result }));
  }
}

// Stops all local worker resources in dependency-safe order.
async function stopDevWorker(handles: WorkerRuntimeHandles): Promise<void> {
  clearInterval(handles.interval);
  // Stop the heartbeat first (best-effort row delete) so the liveness signal flips before shutdown, and
  // while the pool is still open for the delete.
  await handles.heartbeat.stop();
  await Promise.all(handles.workers.map((worker) => worker.close()));
  await handles.taskClient.close();
  await handles.pool.end();
}

// Registers process signal handlers for graceful worker shutdown.
function registerShutdown(handles: WorkerRuntimeHandles): void {
  let closing = false;
  const shutdown = (): void => {
    if (closing) {
      return;
    }

    closing = true;
    void stopDevWorker(handles).finally(() => process.exit(0));
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1]?.endsWith("dev-worker.ts") === true) {
  const handles = await startDevWorker();
  registerShutdown(handles);
}
