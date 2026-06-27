import { describe, expect, it } from "vitest";

import {
  personaDocumentSchema,
  personaHeadSchema,
  personaRepositoryCommitSchema,
  personaSnapshotSchema
} from "@persona-agent/contracts";

const generatedAt = "2026-06-27T00:00:00.000Z";

function coreProfile() {
  return {
    id: "core_contract",
    workspaceId: "ws_contract",
    personId: "person_contract",
    snapshotId: "snap_contract",
    identityFacts: [],
    valueSystem: {},
    generatedAt
  };
}

describe("v8 snapshot commit contracts", () => {
  it("requires manifest objects and snapshot refs on repository commits", () => {
    expect(
      personaRepositoryCommitSchema.parse({
        id: "commit_contract",
        workspaceId: "ws_contract",
        commitNumber: 1,
        commitHash: "hash_contract",
        trigger: "source_merge",
        sourceManifest: {
          sourceDocumentIds: ["src_contract"],
          sourceHashes: ["hash_source"]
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
        affectedPersonIds: ["person_contract"],
        snapshotRefs: [{ personId: "person_contract", snapshotId: "snap_contract" }],
        changeSummary: {
          changedPersonIds: ["person_contract"],
          addedPatternCount: 1,
          disabledPatternCount: 0,
          changedIdentityFactCount: 0,
          evidenceGapCount: 0
        },
        createdAt: generatedAt
      })
    ).toMatchObject({
      commitNumber: 1
    });
  });

  it("keeps PersonaHead optional until atomic commit finalization moves it", () => {
    expect(
      personaHeadSchema.parse({
        workspaceId: "ws_contract",
        updatedAt: generatedAt
      })
    ).toMatchObject({
      workspaceId: "ws_contract"
    });
  });

  it("assembles PersonaSnapshot and PersonaDocument by commit id without CandidateObservation", () => {
    const snapshot = personaSnapshotSchema.parse({
      id: "snap_contract",
      workspaceId: "ws_contract",
      commitId: "commit_contract",
      personId: "person_contract",
      coreProfile: coreProfile(),
      dialogueProfile: { personId: "person_contract", snapshotId: "snap_contract", patterns: {}, generatedAt },
      decisionProfile: { personId: "person_contract", snapshotId: "snap_contract", patterns: {}, generatedAt },
      relationshipMemories: [],
      topicMemories: [],
      evidenceGaps: [],
      dynamicContext: [],
      generatedAt
    });

    expect(
      personaDocumentSchema.parse({
        workspaceId: "ws_contract",
        personId: "person_contract",
        personaCommitId: "commit_contract",
        commitNumber: 1,
        coreProfile: snapshot.coreProfile,
        dialogueProfile: snapshot.dialogueProfile,
        decisionProfile: snapshot.decisionProfile,
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: [],
        dynamicContext: [],
        generatedAt
      })
    ).toMatchObject({
      personaCommitId: "commit_contract"
    });
  });
});
