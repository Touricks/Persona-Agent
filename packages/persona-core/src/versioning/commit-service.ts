import {
  personaHeadSchema,
  personaRepositoryCommitSchema,
  type PersonaChangeSummary,
  type PersonaHead,
  type PersonaPipelineManifest,
  type PersonaRepositoryCommit,
  type PersonaSnapshot,
  type PersonaSourceManifest
} from "@persona-agent/contracts";
import { buildPersonaSnapshot, type PersonaSnapshotSeed } from "../snapshot/snapshot-builder.js";
import { buildCommitHash, buildCommitId, buildSnapshotId } from "./commit-manifest.js";

export interface CreatePersonaCommitInput {
  workspaceId: string;
  parentCommit?: {
    id: string;
    commitNumber: number;
  };
  currentHead: PersonaHead;
  trigger: PersonaRepositoryCommit["trigger"];
  sourceManifest: PersonaSourceManifest;
  pipelineManifest: PersonaPipelineManifest;
  snapshotSeeds: PersonaSnapshotSeed[];
  createdAt: string;
}

export type CreatePersonaCommitResult =
  | {
      ok: true;
      commit: PersonaRepositoryCommit;
      snapshots: PersonaSnapshot[];
      head: PersonaHead;
    }
  | {
      ok: false;
      error: Error;
      head: PersonaHead;
    };

export function createPersonaCommit(input: CreatePersonaCommitInput): CreatePersonaCommitResult {
  try {
    const commitNumber = (input.parentCommit?.commitNumber ?? 0) + 1;
    const affectedPersonIds = input.snapshotSeeds.map((seed) => seed.personId).sort((left, right) => left.localeCompare(right));
    const changeSummary = buildChangeSummary(input.snapshotSeeds, input.trigger);
    const commitHash = buildCommitHash({
      workspaceId: input.workspaceId,
      ...(input.parentCommit ? { parentCommitId: input.parentCommit.id } : {}),
      commitNumber,
      trigger: input.trigger,
      sourceManifest: input.sourceManifest,
      pipelineManifest: input.pipelineManifest,
      affectedPersonIds,
      changeSummary,
      snapshotContent: input.snapshotSeeds,
      createdAt: input.createdAt
    });
    const commitId = buildCommitId(commitHash);
    const snapshots = input.snapshotSeeds.map((seed) =>
      buildPersonaSnapshot({
        workspaceId: input.workspaceId,
        commitId,
        snapshotId: buildSnapshotId(commitId, seed.personId),
        seed,
        generatedAt: input.createdAt
      })
    );
    const commit = personaRepositoryCommitSchema.parse({
      id: commitId,
      workspaceId: input.workspaceId,
      ...(input.parentCommit ? { parentCommitId: input.parentCommit.id } : {}),
      commitNumber,
      trigger: input.trigger,
      commitHash,
      sourceManifest: input.sourceManifest,
      pipelineManifest: input.pipelineManifest,
      affectedPersonIds,
      snapshotRefs: snapshots.map((snapshot) => ({
        personId: snapshot.personId,
        snapshotId: snapshot.id
      })),
      changeSummary,
      createdAt: input.createdAt
    });
    const head = personaHeadSchema.parse({
      workspaceId: input.workspaceId,
      activeCommitId: commit.id,
      activeCommitNumber: commit.commitNumber,
      updatedAt: input.createdAt
    });

    return { ok: true, commit, snapshots, head };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error("Persona commit creation failed."),
      head: input.currentHead
    };
  }
}

function buildChangeSummary(snapshotSeeds: PersonaSnapshotSeed[], trigger: PersonaRepositoryCommit["trigger"]): PersonaChangeSummary {
  const changedPersonIds = snapshotSeeds.map((seed) => seed.personId).sort((left, right) => left.localeCompare(right));
  if (trigger === "no_change") {
    return {
      changedPersonIds,
      addedPatternCount: 0,
      disabledPatternCount: 0,
      changedIdentityFactCount: 0,
      evidenceGapCount: 0
    };
  }

  return {
    changedPersonIds,
    addedPatternCount: snapshotSeeds.reduce((count, seed) => count + countPatterns(seed), 0),
    disabledPatternCount: 0,
    changedIdentityFactCount: snapshotSeeds.reduce((count, seed) => count + seed.coreProfile.identityFacts.length, 0),
    evidenceGapCount: snapshotSeeds.reduce((count, seed) => count + seed.evidenceGaps.length, 0)
  };
}

function countPatterns(seed: PersonaSnapshotSeed): number {
  return (
    Object.values(seed.coreProfile.valueSystem).reduce((count, patterns) => count + patterns.length, 0) +
    Object.values(seed.dialogueProfile.patterns).reduce((count, patterns) => count + patterns.length, 0) +
    Object.values(seed.decisionProfile.patterns).reduce((count, patterns) => count + patterns.length, 0) +
    seed.relationshipMemories.reduce(
      (count, memory) => count + Object.values(memory.patterns).reduce((nested, patterns) => nested + patterns.length, 0),
      0
    ) +
    seed.topicMemories.reduce(
      (count, memory) => count + Object.values(memory.patterns).reduce((nested, patterns) => nested + patterns.length, 0),
      0
    )
  );
}
