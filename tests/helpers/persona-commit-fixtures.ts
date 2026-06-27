import type { PersonaCommitBuildRequest, PersonaSnapshotSeedDto } from "@persona-agent/contracts";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "./persona-memory.js";

export const personaCommitFixtureDate = "2026-06-27T08:00:00.000Z";

export function personaSnapshotSeed(input: {
  workspaceId: string;
  personId: string;
  statement: string;
}): PersonaSnapshotSeedDto {
  return {
    personId: input.personId,
    coreProfile: {
      ...coreProfileSeed(input.personId),
      workspaceId: input.workspaceId,
      identityFacts: [
        {
          statement: input.statement,
          assertionEvidenceRefIds: ["evref_commit-fixture"]
        }
      ]
    },
    dialogueProfile: emptyDialogueProfile(input.personId),
    decisionProfile: emptyDecisionProfile(input.personId),
    relationshipMemories: [],
    topicMemories: [],
    evidenceGaps: []
  };
}

export function personaCommitBuildRequest(input: {
  workspaceId: string;
  personId: string;
  statement: string;
  createdAt?: string;
  trigger?: PersonaCommitBuildRequest["trigger"];
}): PersonaCommitBuildRequest {
  return {
    currentHead: {
      workspaceId: input.workspaceId,
      updatedAt: "2026-06-26T00:00:00.000Z"
    },
    trigger: input.trigger ?? "source_merge",
    sourceManifest: {
      sourceDocumentIds: ["src_commit-fixture"],
      sourceHashes: ["hash_commit_fixture"]
    },
    pipelineManifest: {
      parserVersion: "parser-v1",
      windowPolicyVersion: "window-v1",
      extractorSchemaVersions: {
        core: "core-v1",
        dialogue: "dialogue-v1",
        decision: "decision-v1",
        relationship: "relationship-v1",
        topic: "topic-v1"
      },
      aggregationPolicyVersion: "aggregation-v1"
    },
    snapshotSeeds: [
      personaSnapshotSeed({
        workspaceId: input.workspaceId,
        personId: input.personId,
        statement: input.statement
      })
    ],
    createdAt: input.createdAt ?? personaCommitFixtureDate
  };
}
