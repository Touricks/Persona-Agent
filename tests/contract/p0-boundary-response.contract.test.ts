import { describe, expect, it } from "vitest";

import { personaAnswerResponseSchema } from "@persona-agent/contracts";
import { createPostgresPersonaRepository } from "@persona-agent/db";
import { assemblePersonaDocument, createPersonaCommit } from "@persona-agent/persona-core";
import { createApp } from "../../apps/api/src/app.js";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

const generatedAt = "2026-06-27T07:40:00.000Z";

describe("P0 answer boundary response", () => {
  it("returns a commit-pinned no_answer response when no evidence is retrieved", async () => {
    const workspaceId = "ws_answer-boundary";
    const personId = "person_answer-boundary";
    let commitId = "";

    await withMigratedDatabase(async (database) => {
      const repository = createPostgresPersonaRepository(database);
      await clearPersonaCommitRows(database, workspaceId);
      const created = createPersonaCommit({
        workspaceId,
        currentHead: { workspaceId, updatedAt: "2026-06-26T00:00:00.000Z" },
        trigger: "source_merge",
        sourceManifest: {
          sourceDocumentIds: ["src_answer-boundary"],
          sourceHashes: ["hash_answer_boundary"]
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
            personId,
            coreProfile: {
              ...coreProfileSeed(personId),
              workspaceId,
              identityFacts: []
            },
            dialogueProfile: emptyDialogueProfile(personId),
            decisionProfile: emptyDecisionProfile(personId),
            relationshipMemories: [],
            topicMemories: [],
            evidenceGaps: [
              {
                id: "gap_answer-boundary",
                personId,
                domain: "decision",
                description: "No decision evidence is present for this question.",
                evidenceRefIds: [],
                createdAt: generatedAt
              }
            ]
          }
        ],
        createdAt: generatedAt
      });
      expect(created.ok).toBe(true);
      if (!created.ok) {
        throw new Error("expected persisted answer commit");
      }
      await repository.saveCommitAtomic({
        commit: created.commit,
        snapshots: created.snapshots,
        documents: created.snapshots.map((snapshot) =>
          assemblePersonaDocument({ commit: created.commit, snapshot, generatedAt: created.commit.createdAt })
        ),
        expectedParentCommitId: null
      });
      commitId = created.commit.id;
    });

    const app = createApp();
    const response = await app.request(`/api/workspaces/${workspaceId}/persona-answers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        personId,
        personaCommitId: commitId,
        question: "What should I infer?",
        requestedMode: "direct",
        policyVersion: "answer-policy-v1"
      })
    });

    expect(response.status).toBe(200);
    const parsed = personaAnswerResponseSchema.parse(await response.json()).data;
    expect(parsed.answer).toMatchObject({
      personaCommitId: commitId,
      mode: "no_answer",
      question: "What should I infer?"
    });
    expect(parsed.trace).toMatchObject({
      personaCommitId: commitId,
      retrievedEvidenceRefIds: [],
      evidenceGapIds: ["gap_answer-boundary"]
    });
  });
});
