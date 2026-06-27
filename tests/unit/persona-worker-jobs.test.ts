import { describe, expect, it } from "vitest";

import type { PersonaDocument, PersonaHead, PersonaRepositoryCommit } from "@persona-agent/contracts";
import { runPersonaDocumentBuildJob } from "../../apps/worker/src/jobs/persona-document-build.js";
import { runPersonaSnapshotBuildJob } from "../../apps/worker/src/jobs/persona-snapshot-build.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";

const createdAt = "2026-06-27T04:00:00.000Z";

describe("persona worker jobs", () => {
  it("builds a persona commit from loaded snapshot seeds and saves the finalized head", async () => {
    let savedCommit: PersonaRepositoryCommit | undefined;
    let savedHead: PersonaHead | undefined;
    let savedDocuments: PersonaDocument[] | undefined;

    const result = await runPersonaSnapshotBuildJob(
      {
        workspaceId: "ws_test",
        trigger: "source_merge",
        affectedPersonIds: ["person_test"]
      },
      {
        loadCurrentHead: async () => ({ workspaceId: "ws_test", updatedAt: "2026-06-26T00:00:00.000Z" }),
        loadParentCommit: async () => null,
        loadSnapshotSeeds: async () => [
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
        loadSourceManifest: async () => ({ sourceDocumentIds: ["src_test"], sourceHashes: ["hash_source"] }),
        loadPipelineManifest: async () => ({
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
        }),
        savePersonaCommit: async (commitResult) => {
          savedCommit = commitResult.commit;
          savedHead = commitResult.head;
          savedDocuments = commitResult.documents;
        },
        now: () => createdAt
      }
    );

    expect(result.commit.trigger).toBe("source_merge");
    expect(result.snapshots[0]?.personId).toBe("person_test");
    expect(result.documents[0]?.personaCommitId).toBe(result.commit.id);
    expect(savedCommit?.id).toBe(result.commit.id);
    expect(savedHead?.activeCommitId).toBe(result.commit.id);
    expect(savedDocuments?.[0]?.personaCommitId).toBe(result.commit.id);
  });

  it("loads a persisted persona document from an explicit commit and person selector", async () => {
    const snapshotBuild = await runPersonaSnapshotBuildJob(
      {
        workspaceId: "ws_test",
        trigger: "source_merge",
        affectedPersonIds: ["person_test"]
      },
      {
        loadCurrentHead: async () => ({ workspaceId: "ws_test", updatedAt: "2026-06-26T00:00:00.000Z" }),
        loadParentCommit: async () => null,
        loadSnapshotSeeds: async () => [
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
        loadSourceManifest: async () => ({ sourceDocumentIds: ["src_test"], sourceHashes: ["hash_source"] }),
        loadPipelineManifest: async () => ({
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
        }),
        savePersonaCommit: async () => undefined,
        now: () => createdAt
      }
    );
    const persistedDocument = snapshotBuild.documents[0] as PersonaDocument;

    const document = await runPersonaDocumentBuildJob(
      {
        workspaceId: "ws_test",
        personId: "person_test",
        personaCommitId: snapshotBuild.commit.id
      },
      {
        loadPersonaDocument: async () => persistedDocument
      }
    );

    expect(document).toMatchObject({
      personId: "person_test",
      personaCommitId: snapshotBuild.commit.id
    });
  });
});
