import { outboxPublishJobPayloadSchema } from "@persona-agent/contracts";
import {
  createDatabase,
  createPostgresEvidenceRepository,
  createPostgresImportRepository,
  createPostgresQueueOutboxRepository,
  runCoreMigrations,
  type DatabaseRuntime
} from "@persona-agent/db";
import { createResponsesProviderClient } from "@persona-agent/ai";
import { createLocalTraceWriter } from "@persona-agent/local-trace";
import { getProjectWorkspaceReadiness } from "@persona-agent/local-workspace";
import { readWorkerEnv } from "./env.js";
import type { PersonaQueueName } from "./queues.js";
import {
  createEvidenceWindowBuildHandler,
  type EvidenceWindowBuildDependencies
} from "./jobs/evidence-window-build.js";
import {
  createImportNormalizationHandler,
  type ImportNormalizationDependencies
} from "./jobs/import-normalization.js";
import {
  createWindowExtractionOrchestrationHandler,
  createWindowExtractionRepositoryDependencies
} from "./jobs/window-extraction-orchestration.js";
import {
  createObservationValidationHandler,
  createObservationValidationRepositoryDependencies,
  type ObservationValidationDependencies
} from "./jobs/observation-validation.js";
import {
  createPersonaDocumentBuildHandler,
  type PersonaDocumentBuildDependencies
} from "./jobs/persona-document-build.js";
import {
  createPersonaSnapshotBuildHandler,
  type PersonaSnapshotBuildDependencies
} from "./jobs/persona-snapshot-build.js";
import { listRegisteredQueues } from "./queues.js";
import { createImportNormalizationRepositoryDependencies } from "./jobs/import-normalization.js";
import { createOutboxPublisher, type OutboxPublisher } from "./runtime/outbox-publisher.js";
import { createQueueEventsRuntime, type QueueEventsRuntime } from "./runtime/queue-events.js";
import { createQueueRuntimeRegistry, type QueueRuntimeRegistry } from "./runtime/queue-registry.js";
import { redisConnectionOptions } from "./runtime/redis.js";
import { shutdownQueueRuntime, type QueueShutdownReport } from "./runtime/shutdown.js";
import { createWorkerRuntimeRegistry, type WorkerRuntimeRegistry } from "./runtime/worker-registry.js";

export type WorkerJobHandler = (payload: unknown) => Promise<void>;
export type WorkerJobHandlers = Partial<Record<PersonaQueueName, WorkerJobHandler>>;

export interface WorkerRuntimeDependencies {
  evidenceWindowBuild?: EvidenceWindowBuildDependencies;
  importNormalization?: ImportNormalizationDependencies;
  observationValidation?: ObservationValidationDependencies;
  personaSnapshotBuild?: PersonaSnapshotBuildDependencies;
  personaDocumentBuild?: PersonaDocumentBuildDependencies;
}

export interface StartedWorkerRuntime {
  database: DatabaseRuntime;
  queueRegistry: QueueRuntimeRegistry;
  workerRegistry: WorkerRuntimeRegistry;
  queueEvents: QueueEventsRuntime;
  outboxPublisher: OutboxPublisher;
  shutdown(): Promise<QueueShutdownReport>;
}

export function createDefaultWorkerHandlers(dependencies: WorkerRuntimeDependencies = {}): WorkerJobHandlers {
  return {
    "evidence-window-build": dependencies.evidenceWindowBuild
      ? createEvidenceWindowBuildHandler(dependencies.evidenceWindowBuild)
      : missingDependenciesHandler("evidence-window-build"),
    "import-normalization": dependencies.importNormalization
      ? createImportNormalizationHandler(dependencies.importNormalization)
      : missingDependenciesHandler("import-normalization"),
    "window-extraction-orchestration": missingDependenciesHandler("window-extraction-orchestration"),
    "observation-validation": dependencies.observationValidation
      ? createObservationValidationHandler(dependencies.observationValidation)
      : missingDependenciesHandler("observation-validation"),
    "person-evidence-indexing": missingDependenciesHandler("person-evidence-indexing"),
    "cross-window-aggregation": missingDependenciesHandler("cross-window-aggregation"),
    "persona-snapshot-build": dependencies.personaSnapshotBuild
      ? createPersonaSnapshotBuildHandler(dependencies.personaSnapshotBuild)
      : missingDependenciesHandler("persona-snapshot-build"),
    "persona-document-build": dependencies.personaDocumentBuild
      ? createPersonaDocumentBuildHandler(dependencies.personaDocumentBuild)
      : missingDependenciesHandler("persona-document-build"),
    evaluation: missingDependenciesHandler("evaluation")
  };
}

export function createWorkerDispatcher(handlers: WorkerJobHandlers = createDefaultWorkerHandlers()) {
  return {
    queues: listRegisteredQueues(),
    async dispatch(queueName: PersonaQueueName, payload: unknown): Promise<void> {
      const handler = handlers[queueName];
      if (!handler) {
        throw new Error(`No v8 Phase 0 worker handler registered for ${queueName}`);
      }
      await handler(payload);
    }
  };
}

export async function startWorker(): Promise<StartedWorkerRuntime> {
  const env = readWorkerEnv();
  const database = createDatabase({ connectionString: env.databaseUrl });
  await runCoreMigrations(database);

  const connection = redisConnectionOptions(env.redisUrl);
	  const importRepository = createPostgresImportRepository(database);
	  const evidenceRepository = createPostgresEvidenceRepository(database);
	  const queueOutboxRepository = createPostgresQueueOutboxRepository(database);
	  const queueRegistry = createQueueRuntimeRegistry({ connection });
  const outboxPublisher = createOutboxPublisher({
    repository: queueOutboxRepository,
    queueRegistry
  });
	  const importNormalization = createImportNormalizationRepositoryDependencies({
	    importRepository,
	    now: () => new Date().toISOString()
	  });
  const providerRuntime = createProviderClientFromWorkerEnv(env);
		  const localTraceWriter = await createLocalTraceWriter(env.localTrace);
		  const windowExtraction = createWindowExtractionRepositoryDependencies({
		    database,
		    evidenceRepository,
		    importRepository,
		    queueRegistry,
		    providerClient: providerRuntime.providerClient,
		    providerModel: providerRuntime.providerModel,
		    localTraceWriter,
		    now: () => new Date().toISOString()
		  });
		  const observationValidation = createObservationValidationRepositoryDependencies({
		    evidenceRepository,
		    importRepository,
		    now: () => new Date().toISOString()
		  });
		  const workerRegistry = createWorkerRuntimeRegistry({
		    connection,
		    queueNames: ["import-normalization", "outbox-publish", "window-extraction-orchestration", "observation-validation"],
		    handlers: {
		      "import-normalization": createImportNormalizationHandler(importNormalization),
		      "outbox-publish": async (payload) => {
		        const parsed = outboxPublishJobPayloadSchema.parse(payload);
		        await outboxPublisher.publishOne(parsed.outboxId);
		      },
		      "window-extraction-orchestration": createWindowExtractionOrchestrationHandler(windowExtraction),
		      "observation-validation": createObservationValidationHandler(observationValidation)
		    }
		  });
		  const queueEvents = createQueueEventsRuntime({
		    connection,
		    queueNames: ["import-normalization", "outbox-publish", "window-extraction-orchestration", "observation-validation"]
		  });
  const queues = listRegisteredQueues().join(", ");
  const projectWorkspaceProfile = getProjectWorkspaceReadiness(env.projectWorkspace);
  console.log(`Persona Agent v8 queue worker ready. Registered queues: ${queues}`);
  console.log(
    `Persona Agent project workspace ${projectWorkspaceProfile.status}: ${projectWorkspaceProfile.personDirectory} (${projectWorkspaceProfile.configurationSource})`
  );

  return {
    database,
    queueRegistry,
    workerRegistry,
    queueEvents,
    outboxPublisher,
	    async shutdown() {
	      const report = await shutdownQueueRuntime({
	        workers: workerRegistry,
	        queueEvents,
	        queues: queueRegistry,
	        db: database
	      });
        await localTraceWriter.close?.();
        return report;
	    }
	  };
	}

function createProviderClientFromWorkerEnv(env: ReturnType<typeof readWorkerEnv>) {
  if (!env.textBaseUrl || !env.textEndpointId || !env.textApiKey) {
    throw new Error("provider-unavailable: missing TEXT_BASE_URL, TEXT_ENDPOINT_ID, or TEXT_API_KEY");
  }
  return {
    providerModel: env.textEndpointId,
    providerClient: createResponsesProviderClient({
      baseUrl: env.textBaseUrl,
      endpointId: env.textEndpointId,
      apiKey: env.textApiKey
    })
  };
}

function missingDependenciesHandler(queueName: PersonaQueueName): WorkerJobHandler {
  return async () => {
    throw new Error(`Worker dependencies are required before dispatching ${queueName}.`);
  };
}
