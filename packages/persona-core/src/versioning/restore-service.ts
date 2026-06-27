import type {
  PersonaHead,
  PersonaRepositoryCommit,
  PersonaSnapshot
} from "@persona-agent/contracts";
import { personaSnapshotToSeed } from "../snapshot/snapshot-builder.js";
import { createPersonaCommit, type CreatePersonaCommitResult } from "./commit-service.js";

export interface RestorePersonaCommitInput {
  workspaceId: string;
  currentCommit: PersonaRepositoryCommit;
  currentHead: PersonaHead;
  targetCommit: PersonaRepositoryCommit;
  targetSnapshots: PersonaSnapshot[];
  restoredAt: string;
}

export function restorePersonaCommit(input: RestorePersonaCommitInput): CreatePersonaCommitResult {
  return createPersonaCommit({
    workspaceId: input.workspaceId,
    parentCommit: {
      id: input.currentCommit.id,
      commitNumber: input.currentCommit.commitNumber
    },
    currentHead: input.currentHead,
    trigger: "restore",
    sourceManifest: input.targetCommit.sourceManifest,
    pipelineManifest: input.targetCommit.pipelineManifest,
    snapshotSeeds: input.targetSnapshots.map(personaSnapshotToSeed),
    createdAt: input.restoredAt
  });
}
