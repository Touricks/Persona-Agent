import {
  personaSnapshotBuildJobPayloadSchema,
  type PersonaDocument,
  type PersonaHead,
  type PersonaPipelineManifest,
  type PersonaRepositoryCommit,
  type PersonaSnapshot,
  type PersonaSnapshotBuildJobPayload,
  type PersonaSourceManifest
} from "@persona-agent/contracts";
import { assemblePersonaDocument, createPersonaCommit, type PersonaSnapshotSeed } from "@persona-agent/persona-core";

export interface PersonaSnapshotBuildDependencies {
  loadCurrentHead(payload: PersonaSnapshotBuildJobPayload): Promise<PersonaHead>;
  loadParentCommit(payload: PersonaSnapshotBuildJobPayload): Promise<PersonaRepositoryCommit | null>;
  loadSnapshotSeeds(payload: PersonaSnapshotBuildJobPayload): Promise<PersonaSnapshotSeed[]>;
  loadSourceManifest(payload: PersonaSnapshotBuildJobPayload): Promise<PersonaSourceManifest>;
  loadPipelineManifest(payload: PersonaSnapshotBuildJobPayload): Promise<PersonaPipelineManifest>;
  savePersonaCommit(result: {
    commit: PersonaRepositoryCommit;
    snapshots: PersonaSnapshot[];
    documents: PersonaDocument[];
    head: PersonaHead;
  }): Promise<void>;
  now(): string;
}

export interface PersonaSnapshotBuildResult {
  commit: PersonaRepositoryCommit;
  snapshots: PersonaSnapshot[];
  documents: PersonaDocument[];
  head: PersonaHead;
}

export async function runPersonaSnapshotBuildJob(
  payload: unknown,
  dependencies: PersonaSnapshotBuildDependencies
): Promise<PersonaSnapshotBuildResult> {
  const parsedPayload = personaSnapshotBuildJobPayloadSchema.parse(payload);
  const [currentHead, parentCommit, snapshotSeeds, sourceManifest, pipelineManifest] = await Promise.all([
    dependencies.loadCurrentHead(parsedPayload),
    dependencies.loadParentCommit(parsedPayload),
    dependencies.loadSnapshotSeeds(parsedPayload),
    dependencies.loadSourceManifest(parsedPayload),
    dependencies.loadPipelineManifest(parsedPayload)
  ]);

  if (parsedPayload.parentCommitId && parentCommit?.id !== parsedPayload.parentCommitId) {
    throw new Error(`Parent commit ${parsedPayload.parentCommitId} is required for persona snapshot build.`);
  }

  const result = createPersonaCommit({
    workspaceId: parsedPayload.workspaceId,
    ...(parentCommit ? { parentCommit: { id: parentCommit.id, commitNumber: parentCommit.commitNumber } } : {}),
    currentHead,
    trigger: parsedPayload.trigger,
    sourceManifest,
    pipelineManifest,
    snapshotSeeds,
    createdAt: dependencies.now()
  });

  if (!result.ok) {
    throw result.error;
  }

  const documents = result.snapshots.map((snapshot) =>
    assemblePersonaDocument({ commit: result.commit, snapshot, generatedAt: result.commit.createdAt })
  );

  await dependencies.savePersonaCommit({
    commit: result.commit,
    snapshots: result.snapshots,
    documents,
    head: result.head
  });

  return { ...result, documents };
}

export function createPersonaSnapshotBuildHandler(dependencies: PersonaSnapshotBuildDependencies) {
  return async function personaSnapshotBuildHandler(payload: unknown): Promise<void> {
    await runPersonaSnapshotBuildJob(payload, dependencies);
  };
}
