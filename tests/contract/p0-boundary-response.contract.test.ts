import { describe, expect, it } from "vitest";

import { personaAnswerResponseSchema } from "@persona-agent/contracts";
import { createApp } from "../../apps/api/src/app.js";

const generatedAt = "2026-06-27T07:40:00.000Z";

describe("P0 answer boundary response", () => {
  it("returns a commit-pinned no_answer response when no evidence is retrieved", async () => {
    const app = createApp();
    const response = await app.request("/api/workspaces/ws_test/persona-answers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        personaDocument: {
          workspaceId: "ws_test",
          personId: "person_test",
          personaCommitId: "commit_answer",
          commitNumber: 1,
          coreProfile: {
            id: "core_answer",
            workspaceId: "ws_test",
            personId: "person_test",
            snapshotId: "snap_answer",
            identityFacts: [],
            valueSystem: {},
            generatedAt
          },
          dialogueProfile: {
            personId: "person_test",
            snapshotId: "snap_answer",
            patterns: {},
            generatedAt
          },
          decisionProfile: {
            personId: "person_test",
            snapshotId: "snap_answer",
            patterns: {},
            generatedAt
          },
          relationshipMemories: [],
          topicMemories: [],
          evidenceGaps: [],
          dynamicContext: [],
          generatedAt
        },
        question: "What should I infer?",
        requestedMode: "direct",
        policyVersion: "answer-policy-v1"
      })
    });

    expect(response.status).toBe(200);
    const parsed = personaAnswerResponseSchema.parse(await response.json()).data;
    expect(parsed.answer).toMatchObject({
      personaCommitId: "commit_answer",
      mode: "no_answer",
      question: "What should I infer?"
    });
    expect(parsed.trace).toMatchObject({
      personaCommitId: "commit_answer",
      retrievedEvidenceRefIds: []
    });
  });
});
