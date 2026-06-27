import { describe, expect, it } from "vitest";

import {
  apiErrorResponseSchema,
  personaAuditResponseSchema,
  personaCommitAuditResponseSchema,
  personaCommitBuildResponseSchema,
  personaDocumentBuildResponseSchema,
  personaRestoreResponseSchema
} from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";
import { clearPersonaCommitRows } from "../helpers/persona-db-cleanup.js";
import { coreProfileSeed, emptyDecisionProfile, emptyDialogueProfile } from "../helpers/persona-memory.js";
import { withMigratedDatabase } from "../helpers/queue-runtime.js";

const firstAt = "2026-06-27T05:00:00.000Z";
const secondAt = "2026-06-27T05:10:00.000Z";

describe("Persona API contract", () => {
  it("builds commits, persona documents, restore commits, and audit metadata", async () => {
    const workspaceId = "ws_persona-api-contract";
    const personId = "person_persona-api-contract";
    await withMigratedDatabase(async (database) => clearPersonaCommitRows(database, workspaceId));
    const app = createApp();

    const firstResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(commitRequest({ workspaceId, personId, createdAt: firstAt, statement: "Prefers source-linked summaries." }))
    });
    expect(firstResponse.status).toBe(200);
    const first = personaCommitBuildResponseSchema.parse(await firstResponse.json()).data;

    const secondResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        commitRequest({
          workspaceId,
          personId,
          createdAt: secondAt,
          parentCommit: { id: first.commit.id, commitNumber: first.commit.commitNumber },
          currentHead: first.head,
          statement: "Prefers short answer summaries."
        })
      )
    });
    expect(secondResponse.status).toBe(200);
    const second = personaCommitBuildResponseSchema.parse(await secondResponse.json()).data;

    const documentResponse = await app.request(`/api/workspaces/${workspaceId}/persona-documents/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        personId,
        personaCommitId: first.commit.id,
        generatedAt: "2026-06-27T05:20:00.000Z"
      })
    });
    expect(documentResponse.status).toBe(200);
    expect(personaDocumentBuildResponseSchema.parse(await documentResponse.json()).data.personaDocument).toMatchObject({
      personaCommitId: first.commit.id,
      commitNumber: first.commit.commitNumber
    });

    const restoreResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits/restore`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetCommitId: first.commit.id,
        restoredAt: "2026-06-27T05:30:00.000Z"
      })
    });
    expect(restoreResponse.status).toBe(200);
    expect(personaRestoreResponseSchema.parse(await restoreResponse.json()).data.commit).toMatchObject({
      parentCommitId: second.commit.id,
      trigger: "restore"
    });

    const historyResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits`);
    expect(historyResponse.status).toBe(200);
    const history = personaCommitAuditResponseSchema.parse(await historyResponse.json()).data.commits;
    expect(history.at(-1)).toMatchObject({ trigger: "restore" });
    expect(history.map((commit) => commit.commitNumber)).toEqual([...history.map((commit) => commit.commitNumber)].sort((left, right) => left - right));

    const auditResponse = await app.request(`/api/workspaces/${workspaceId}/audit`);
    expect(auditResponse.status).toBe(200);
    const audit = personaAuditResponseSchema.parse(await auditResponse.json()).data;
    expect(audit.routes).toContain("/api/workspaces/{workspaceId}/persona-commits/build");
    expect(audit.contractSurface).toContain("PersonaDocument");
  });

  it("returns stable persisted-read errors for missing head and missing document", async () => {
    const workspaceId = "ws_persona-route-missing";
    await withMigratedDatabase(async (database) => clearPersonaCommitRows(database, workspaceId));
    const app = createApp();

    const missingHead = await app.request(`/api/workspaces/${workspaceId}/persona-documents/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ personId: "person_missing-route" })
    });
    expect(missingHead.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await missingHead.json()).error.code).toBe("persona_head_not_found");

    const commitResponse = await app.request(`/api/workspaces/${workspaceId}/persona-commits/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        commitRequest({
          createdAt: "2026-06-27T05:40:00.000Z",
          statement: "Only one person has a document."
        })
      )
    });
    expect(commitResponse.status).toBe(200);
    const commit = personaCommitBuildResponseSchema.parse(await commitResponse.json()).data.commit;

    const missingDocument = await app.request(`/api/workspaces/${workspaceId}/persona-documents/build`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        personId: "person_missing-route",
        personaCommitId: commit.id
      })
    });
    expect(missingDocument.status).toBe(404);
    expect(apiErrorResponseSchema.parse(await missingDocument.json()).error.code).toBe("persona_document_not_found");
  });
});

function commitRequest(input: {
  workspaceId?: string;
  personId?: string;
  createdAt: string;
  parentCommit?: { id: string; commitNumber: number };
  currentHead?: { workspaceId: string; activeCommitId?: string; activeCommitNumber?: number; updatedAt: string };
  statement: string;
}) {
  const workspaceId = input.workspaceId ?? "ws_test";
  const personId = input.personId ?? "person_test";
  return {
    ...(input.parentCommit ? { parentCommit: input.parentCommit } : {}),
    currentHead: input.currentHead ?? {
      workspaceId,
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
        personId,
        coreProfile: {
          ...coreProfileSeed(personId),
          workspaceId,
          identityFacts: [
            {
              statement: input.statement,
              assertionEvidenceRefIds: ["evref_test"]
            }
          ]
        },
        dialogueProfile: emptyDialogueProfile(personId),
        decisionProfile: emptyDecisionProfile(personId),
        relationshipMemories: [],
        topicMemories: [],
        evidenceGaps: []
      }
    ],
    createdAt: input.createdAt
  };
}
