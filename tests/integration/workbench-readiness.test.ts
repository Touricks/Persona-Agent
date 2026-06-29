import { describe, expect, it } from "vitest";

import { apiErrorResponseSchema, personaCommitBuildResponseSchema, workbenchReadinessResponseSchema } from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

const generatedAt = "2026-06-28T01:00:00.000Z";

describe("Workbench readiness integration", () => {
  it("returns active head, version options, and question-only editable fields", async () => {
    const workspaceId = "ws_workbench-ready";
    const personId = "person_workbench-ready";
    await withMigratedDatabase(async (database) => clearPersonaCommitRows(database, workspaceId));
    const app = createApp();

    const commitResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(commitRequest({ workspaceId, personId, statement: "Prefers evidence-linked answers." }))
    });
    expect(commitResponse.status).toBe(200);
    const commit = personaCommitBuildResponseSchema.parse(await commitResponse.json()).data.commit;

    const readinessResponse = await app.request(`/api/workspaces/${workspaceId}/workbench/personas/${personId}/readiness`);
    expect(readinessResponse.status).toBe(200);
    const readiness = workbenchReadinessResponseSchema.parse(await readinessResponse.json()).data;

    expect(readiness.editableFields).toEqual(["question"]);
    expect(readiness.answerDefaults.commitSelector).toMatchObject({ kind: "active_head", personaCommitId: commit.id });
    expect(readiness.versions).toEqual([
      expect.objectContaining({
        personaCommitId: commit.id,
        isActiveHead: true,
        hasPersonaDocument: true
      })
    ]);
    expect(readiness.blockers.map((blocker) => blocker.code)).not.toContain("persona_document_missing");
  });

  it("reports missing active PersonaDocument as a blocker instead of accepting manual commit ids", async () => {
    const workspaceId = "ws_workbench-missing-doc";
    const committedPersonId = "person_committed";
    const requestedPersonId = "person_missing-doc";
    await withMigratedDatabase(async (database) => clearPersonaCommitRows(database, workspaceId));
    const app = createApp();

    const commitResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        commitRequest({
          workspaceId,
          personId: committedPersonId,
          statement: "Only the committed person has a document."
        })
      )
    });
    expect(commitResponse.status).toBe(200);

    const readinessResponse = await app.request(`/api/workspaces/${workspaceId}/workbench/personas/${requestedPersonId}/readiness`);
    expect(readinessResponse.status).toBe(200);
    const readiness = workbenchReadinessResponseSchema.parse(await readinessResponse.json()).data;

    expect(readiness.activeDocument).toMatchObject({ available: false });
    expect(readiness.blockers.map((blocker) => blocker.code)).toContain("persona_document_missing");
    expect(readiness.blockers.map((blocker) => blocker.code)).toContain("version_unavailable");
  });

  it("returns validation errors for invalid readiness route ids", async () => {
    const app = createApp();
    const response = await app.request("/api/workspaces/not-a-workspace/workbench/personas/not-a-person/readiness");
    expect(response.status).toBe(500);
    expect(apiErrorResponseSchema.parse(await response.json()).error.code).toBe("internal_error");
  });
});

function commitRequest(input: { workspaceId: string; personId: string; statement: string }) {
  return {
    currentHead: {
      workspaceId: input.workspaceId,
      updatedAt: "2026-06-28T00:00:00.000Z"
    },
    trigger: "source_merge",
    sourceManifest: {
      sourceDocumentIds: ["src_workbench"],
      sourceHashes: ["hash_workbench"]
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
        personId: input.personId,
        coreProfile: {
          ...coreProfileSeed(input.personId),
          workspaceId: input.workspaceId,
          identityFacts: [
            {
              statement: input.statement,
              assertionEvidenceRefIds: ["evref_workbench"]
            }
          ]
        },
        dialogueProfile: emptyDialogueProfile(input.personId),
        decisionProfile: emptyDecisionProfile(input.personId),
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt: generatedAt
  };
}
