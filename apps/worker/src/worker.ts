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
  createPersonaDocumentBuildHandler,
  type PersonaDocumentBuildDependencies
} from "./jobs/persona-document-build.js";
import {
  createPersonaSnapshotBuildHandler,
  type PersonaSnapshotBuildDependencies
} from "./jobs/persona-snapshot-build.js";
import { listRegisteredQueues } from "./queues.js";

export type WorkerJobHandler = (payload: unknown) => Promise<void>;
export type WorkerJobHandlers = Partial<Record<PersonaQueueName, WorkerJobHandler>>;

export interface WorkerRuntimeDependencies {
  evidenceWindowBuild?: EvidenceWindowBuildDependencies;
  importNormalization?: ImportNormalizationDependencies;
  personaSnapshotBuild?: PersonaSnapshotBuildDependencies;
  personaDocumentBuild?: PersonaDocumentBuildDependencies;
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
    "observation-validation": missingDependenciesHandler("observation-validation"),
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

export function startWorker(): void {
  const queues = listRegisteredQueues().join(", ");
  console.log(`Persona Agent v8 Phase 0 worker ready. Registered queues: ${queues}`);
}

function missingDependenciesHandler(queueName: PersonaQueueName): WorkerJobHandler {
  return async () => {
    throw new Error(`Worker dependencies are required before dispatching ${queueName}.`);
  };
}
