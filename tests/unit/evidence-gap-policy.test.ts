import { describe, expect, it } from "vitest";

import { buildEvidenceGapDraft, normalizeEvidenceGapQuestion, shouldRecordEvidenceGap } from "@persona-agent/persona-core";

describe("evidence gap policy", () => {
  it("normalizes unsupported questions for similar-gap aggregation", () => {
    expect(normalizeEvidenceGapQuestion("  What will the WEATHER be tomorrow?! ")).toBe("what will the weather be tomorrow");
  });

  it("records gaps only for no-answer transfer outputs", () => {
    expect(shouldRecordEvidenceGap("no_answer")).toBe(true);
    expect(shouldRecordEvidenceGap("bounded")).toBe(false);
  });

  it("builds a gap draft without persona fact claims", () => {
    expect(
      buildEvidenceGapDraft({
        workspaceId: "ws_1",
        questionId: "q_1",
        questionText: "What will the weather be tomorrow?"
      })
    ).toEqual({
      workspaceId: "ws_1",
      questionId: "q_1",
      questionText: "What will the weather be tomorrow?",
      normalizedQuestion: "what will the weather be tomorrow",
      answerMode: "no_answer",
      status: "open"
    });
  });
});
