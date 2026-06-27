import { describe, expect, it } from "vitest";

import { runAnswerCommitCoverageEvaluationJob } from "../../apps/worker/src/jobs/evaluation.js";

const generatedAt = "2026-06-27T07:50:00.000Z";

describe("answer evaluation job", () => {
  it("computes answer commit coverage from saved answers and traces", () => {
    const result = runAnswerCommitCoverageEvaluationJob({
      workspaceId: "ws_test",
      answers: [
        {
          id: "ans_one",
          workspaceId: "ws_test",
          personId: "person_test",
          personaCommitId: "commit_answer",
          question: "What is supported?",
          answer: "Commit-pinned answer.",
          mode: "direct",
          traceId: "trace_one",
          generatedAt
        }
      ],
      traces: [
        {
          id: "trace_one",
          workspaceId: "ws_test",
          personaCommitId: "commit_answer",
          question: "What is supported?",
          retrievedPatternIds: ["identity_decision_style"],
          retrievedEvidenceRefIds: ["evref_answer"],
          evidenceGapIds: [],
          boundaryNotes: ["Uses selected commit evidence."],
          policyVersion: "answer-policy-v1",
          createdAt: generatedAt
        }
      ]
    });

    expect(result).toEqual({
      workspaceId: "ws_test",
      answerCount: 1,
      commitPinnedCount: 1,
      traceMatchedCount: 1,
      coverageRatio: 1
    });
  });
});
