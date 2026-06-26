import { describe, expect, it } from "vitest";

import {
  demoCardAuditFixture,
  demoCorrectionFixture,
  demoEvidenceGapFixture,
  demoMemoryFixture,
  demoWorkspaceFixture,
  transferQuestionEvalSet
} from "@persona-agent/ai";

describe("AI demo fixtures", () => {
  it("exports named immutable demo and eval fixture sets", () => {
    const workspace = demoWorkspaceFixture("ws_demo");

    expect(workspace.fixtureId).toBe("workspace.demo.evidence-first");
    expect(workspace.transcriptText).toContain("Mentor");
    expect(workspace.cards[0]?.evidenceSpanIds).toEqual(["ev_1"]);
    expect(demoCardAuditFixture("ws_demo").cards[0]?.id).toBe("card_1");
    expect(demoCorrectionFixture("ws_demo").corrections[0]?.structuredGuidance).toContain("uncertainty");
    expect(demoMemoryFixture("ws_demo").response.entries[0]?.sourceRefs[0]?.type).toBe("correction_guidance");
    expect(demoEvidenceGapFixture("ws_demo").gaps[0]?.answerMode).toBe("no_answer");
    expect(transferQuestionEvalSet.questions.some((question) => question.expectedMode === "no_answer")).toBe(true);
  });
});
