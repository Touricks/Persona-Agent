import { describe, expect, it } from "vitest";

import { personaHeadSchema, personaRepositoryCommitSchema, personaSnapshotSchema } from "@persona-agent/contracts";
import { createPersonaCommit } from "@persona-agent/persona-core";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";

const createdAt = "2026-06-27T00:00:00.000Z";

describe("persona commit atomicity", () => {
  it("creates a commit, snapshots, and head together without mutating the previous head on snapshot failure", () => {
    const previousHead = personaHeadSchema.parse({
      workspaceId: "ws_test",
      activeCommitId: "commit_previous",
      activeCommitNumber: 7,
      updatedAt: "2026-06-26T00:00:00.000Z"
    });
    const validInput = {
      workspaceId: "ws_test",
      parentCommit: {
        id: "commit_previous",
        commitNumber: 7
      },
      currentHead: previousHead,
      trigger: "source_merge" as const,
      sourceManifest: {
        sourceDocumentIds: ["src_test"],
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
      snapshotSeeds: [
        {
          personId: "person_test",
          coreProfile: coreProfileSeed("person_test"),
          dialogueProfile: emptyDialogueProfile("person_test"),
          decisionProfile: emptyDecisionProfile("person_test"),
          relationshipMemories: [],
          topicMemories: [],
          evidenceGaps: []
        }
      ],
      createdAt
    };

    const committed = createPersonaCommit(validInput);

    expect(committed.ok).toBe(true);
    if (!committed.ok) {
      throw new Error("expected persona commit to succeed");
    }
    expect(personaRepositoryCommitSchema.parse(committed.commit)).toMatchObject({
      workspaceId: "ws_test",
      parentCommitId: "commit_previous",
      commitNumber: 8,
      trigger: "source_merge",
      affectedPersonIds: ["person_test"],
      snapshotRefs: [{ personId: "person_test", snapshotId: committed.snapshots[0]?.id }]
    });
    expect(personaSnapshotSchema.parse(committed.snapshots[0])).toMatchObject({
      workspaceId: "ws_test",
      commitId: committed.commit.id,
      personId: "person_test",
      dynamicContext: []
    });
    expect(committed.head).toMatchObject({
      workspaceId: "ws_test",
      activeCommitId: committed.commit.id,
      activeCommitNumber: 8,
      updatedAt: createdAt
    });

    const failed = createPersonaCommit({
      ...validInput,
      snapshotSeeds: [
        {
          ...validInput.snapshotSeeds[0],
          personId: "person_other"
        }
      ]
    });

    expect(failed.ok).toBe(false);
    expect(failed.head).toEqual(previousHead);
  });
});
