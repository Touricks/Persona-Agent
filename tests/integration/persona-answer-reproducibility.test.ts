import { describe, expect, it } from "vitest";

import { buildPersonaAnswerRecords, retrievePersonaAnswerEvidence } from "@persona-agent/persona-core";
import type { PersonaDocument } from "@persona-agent/contracts";

const generatedAt = "2026-06-27T07:20:00.000Z";

describe("persona answer reproducibility", () => {
  it("pins answer trace to the requested commit and remains stable after head moves", () => {
    const firstDocument = personaDocument({
      commitId: "commit_first",
      statement: "Prefers source-linked decision summaries.",
      evidenceRefId: "evref_first"
    });
    const secondDocument = personaDocument({
      commitId: "commit_second",
      statement: "Prefers concise status summaries.",
      evidenceRefId: "evref_second"
    });

    const retrieval = retrievePersonaAnswerEvidence({
      personaDocument: firstDocument,
      question: "What decision summary style is supported?"
    });
    const answerRecords = buildPersonaAnswerRecords({
      personaDocument: firstDocument,
      question: "What decision summary style is supported?",
      answer: "The selected commit supports source-linked decision summaries.",
      requestedMode: "direct",
      retrieval,
      policyVersion: "answer-policy-v1",
      generatedAt
    });

    expect(answerRecords.answer).toMatchObject({
      personaCommitId: "commit_first",
      traceId: answerRecords.trace.id,
      mode: "direct"
    });
    expect(answerRecords.trace).toMatchObject({
      personaCommitId: "commit_first",
      retrievedPatternIds: ["identity_decision_style"],
      retrievedEvidenceRefIds: ["evref_first"]
    });

    const retrievalAfterHeadMove = retrievePersonaAnswerEvidence({
      personaDocument: firstDocument,
      question: "What decision summary style is supported?"
    });
    const retrievalFromNewHead = retrievePersonaAnswerEvidence({
      personaDocument: secondDocument,
      question: "What decision summary style is supported?"
    });

    expect(retrievalAfterHeadMove).toEqual(retrieval);
    expect(retrievalFromNewHead.retrievedEvidenceRefIds).toEqual(["evref_second"]);
    expect(answerRecords.trace.personaCommitId).toBe("commit_first");
  });
});

function personaDocument(input: { commitId: "commit_first" | "commit_second"; statement: string; evidenceRefId: string }): PersonaDocument {
  return {
    workspaceId: "ws_test",
    personId: "person_test",
    personaCommitId: input.commitId,
    commitNumber: input.commitId === "commit_first" ? 1 : 2,
    coreProfile: {
      id: `core_${input.commitId}`,
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: `snap_${input.commitId}`,
      identityFacts: [
        {
          id: "identity_decision_style",
          statement: input.statement,
          assertionEvidenceRefIds: [input.evidenceRefId],
          firstObservedAt: generatedAt,
          lastObservedAt: generatedAt
        }
      ],
      valueSystem: {},
      generatedAt
    },
    dialogueProfile: {
      personId: "person_test",
      snapshotId: `snap_${input.commitId}`,
      patterns: {},
      generatedAt
    },
    decisionProfile: {
      personId: "person_test",
      snapshotId: `snap_${input.commitId}`,
      patterns: {},
      generatedAt
    },
    relationshipMemories: [],
    topicMemories: [],
    evidenceGaps: [],
    dynamicContext: [],
    generatedAt
  };
}
