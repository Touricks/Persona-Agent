import { describe, expect, it } from "vitest";

import {
  personaAuditResponseSchema,
  personaCommitBuildResponseSchema,
  personaDocumentBuildResponseSchema,
  personaRestoreResponseSchema
} from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";

const firstAt = "2026-06-27T05:00:00.000Z";
const secondAt = "2026-06-27T05:10:00.000Z";

describe("Persona API contract", () => {
  it("builds commits, persona documents, restore commits, and audit metadata", async () => {
    const app = createApp();

    const firstResponse = await app.request("/api/workspaces/ws_test/persona-commits/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(commitRequest({ createdAt: firstAt, statement: "Prefers source-linked summaries." }))
    });
    expect(firstResponse.status).toBe(200);
    const first = personaCommitBuildResponseSchema.parse(await firstResponse.json()).data;

    const secondResponse = await app.request("/api/workspaces/ws_test/persona-commits/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        commitRequest({
          createdAt: secondAt,
          parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
          currentHead: first.head,
          statement: "Prefers short answer summaries."
        })
      )
    });
    expect(secondResponse.status).toBe(200);
    const second = personaCommitBuildResponseSchema.parse(await secondResponse.json()).data;

    const documentResponse = await app.request("/api/workspaces/ws_test/persona-documents/build", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        commit: first.commit,
        snapshot: first.snapshots[0],
        generatedAt: "2026-06-27T05:20:00.000Z"
      })
    });
    expect(documentResponse.status).toBe(200);
    expect(personaDocumentBuildResponseSchema.parse(await documentResponse.json()).data.personaDocument).toMatchObject({
      personaCommitId: first.commit.id,
      commitNumber: first.commit.commitNumber
    });

    const restoreResponse = await app.request("/api/workspaces/ws_test/persona-commits/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        currentCommit: second.commit,
        currentHead: second.head,
        targetCommit: first.commit,
        targetSnapshots: first.snapshots,
        restoredAt: "2026-06-27T05:30:00.000Z"
      })
    });
    expect(restoreResponse.status).toBe(200);
    expect(personaRestoreResponseSchema.parse(await restoreResponse.json()).data.commit).toMatchObject({
      parentCommitId: second.commit.id,
      trigger: "restore"
    });

    const auditResponse = await app.request("/api/workspaces/ws_test/audit");
    expect(auditResponse.status).toBe(200);
    const audit = personaAuditResponseSchema.parse(await auditResponse.json()).data;
    expect(audit.routes).toContain("/api/workspaces/{workspaceId}/persona-commits/build");
    expect(audit.contractSurface).toContain("PersonaDocument");
  });
});

function commitRequest(input: {
  createdAt: string;
  parentCommit?: { id: string; commitNumber: number };
  currentHead?: { workspaceId: string; activeCommitId?: string; activeCommitNumber?: number; updatedAt: string };
  statement: string;
}) {
  return {
    ...(input.parentCommit ? { parentCommit: input.parentCommit } : {}),
    currentHead: input.currentHead ?? {
      workspaceId: "ws_test",
      updatedAt: "2026-06-26T00:00:00.000Z"
    },
    trigger: "source_merge",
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
        coreProfile: {
          ...coreProfileSeed("person_test"),
          identityFacts: [
            {
              statement: input.statement,
              assertionEvidenceRefIds: ["evref_test"]
            }
          ]
        },
        dialogueProfile: emptyDialogueProfile("person_test"),
        decisionProfile: emptyDecisionProfile("person_test"),
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt: input.createdAt
  };
}
