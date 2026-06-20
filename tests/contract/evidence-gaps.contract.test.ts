import { describe, expect, it } from "vitest";

import { evidenceGapSchema, listEvidenceGapsResponseSchema } from "@persona-agent/contracts";

const now = "2026-06-20T10:00:00.000Z";

describe("evidence gap contracts", () => {
  it("accepts lightweight unsupported-question gaps without persona fact fields", () => {
    const gap = evidenceGapSchema.parse({
      id: "gap_1",
      workspaceId: "ws_1",
      questionId: "q_1",
      questionText: "What will the weather be tomorrow?",
      normalizedQuestion: "what will the weather be tomorrow",
      answerMode: "no_answer",
      status: "open",
      similarQuestionCount: 1,
      createdAt: now,
      updatedAt: now
    });

    expect(gap).toMatchObject({
      id: "gap_1",
      status: "open",
      similarQuestionCount: 1
    });
  });

  it("rejects evidence gaps that masquerade as attitude cards", () => {
    expect(
      evidenceGapSchema.safeParse({
        id: "gap_1",
        workspaceId: "ws_1",
        questionId: "q_1",
        questionText: "What will the weather be tomorrow?",
        normalizedQuestion: "what will the weather be tomorrow",
        answerMode: "no_answer",
        status: "open",
        similarQuestionCount: 1,
        claim: "The target prefers weather forecasts.",
        createdAt: now,
        updatedAt: now
      }).success
    ).toBe(false);
  });

  it("lists gaps by workspace for test audit surfaces", () => {
    expect(
      listEvidenceGapsResponseSchema.parse({
        workspaceId: "ws_1",
        gaps: [
          {
            id: "gap_1",
            workspaceId: "ws_1",
            questionId: "q_1",
            questionText: "What will the weather be tomorrow?",
            normalizedQuestion: "what will the weather be tomorrow",
            answerMode: "no_answer",
            status: "open",
            similarQuestionCount: 2,
            createdAt: now,
            updatedAt: now
          }
        ]
      }).gaps[0]?.similarQuestionCount
    ).toBe(2);
  });
});
