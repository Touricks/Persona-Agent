import { describe, expect, it } from "vitest";

import { answerTraceSchema, personaAnswerRequestSchema, personaAnswerSchema } from "@persona-agent/contracts";

const generatedAt = "2026-06-27T07:00:00.000Z";

describe("PersonaAnswer and AnswerTrace contracts", () => {
  it("pins answer traces and answers to an explicit persona commit", () => {
    const trace = answerTraceSchema.parse({
      id: "trace_answer-1",
      workspaceId: "ws_contract",
      personaCommitId: "commit_contract",
      lensId: "lens_contract",
      question: "How should I summarize this person's decision style?",
      retrievedPatternIds: ["pattern_decision_1"],
      retrievedEvidenceRefIds: ["evref_contract"],
      evidenceGapIds: ["gap_contract"],
      boundaryNotes: ["Only decision evidence from the selected commit is used."],
      policyVersion: "answer-policy-v1",
      createdAt: generatedAt
    });

    expect(trace).toMatchObject({
      personaCommitId: "commit_contract",
      retrievedPatternIds: ["pattern_decision_1"],
      policyVersion: "answer-policy-v1"
    });

    expect(
      personaAnswerSchema.parse({
        id: "ans_contract",
        workspaceId: "ws_contract",
        personId: "person_contract",
        personaCommitId: "commit_contract",
        question: "How should I summarize this person's decision style?",
        answer: "Use a bounded summary that cites the selected commit.",
        mode: "bounded",
        traceId: trace.id,
        generatedAt
      })
    ).toMatchObject({
      mode: "bounded",
      personaCommitId: trace.personaCommitId,
      traceId: trace.id
    });
  });

  it("rejects answers without a trace id or explicit persona commit", () => {
    expect(
      personaAnswerSchema.safeParse({
        id: "ans_contract",
        workspaceId: "ws_contract",
        personId: "person_contract",
        question: "What should I do?",
        answer: "No pinned commit.",
        mode: "direct",
        generatedAt
      }).success
    ).toBe(false);
  });

  it("accepts persisted document selectors and rejects caller-supplied PersonaDocument truth", () => {
    expect(
      personaAnswerRequestSchema.parse({
        personId: "person_contract",
        personaCommitId: "commit_contract",
        question: "What should I infer?",
        requestedMode: "direct",
        policyVersion: "answer-policy-v1"
      })
    ).toMatchObject({
      personId: "person_contract",
      personaCommitId: "commit_contract"
    });

    expect(
      personaAnswerRequestSchema.safeParse({
        personaDocument: {},
        question: "What should I infer?"
      }).success
    ).toBe(false);
  });
});
