import { describe, expect, it } from "vitest";

import { applyCorrectionGuidance, classifyFeedbackToCorrection } from "@persona-agent/persona-core";

describe("correction guidance policy", () => {
  it("classifies feedback and applies active guidance to later answers", () => {
    const guidance = classifyFeedbackToCorrection({
      feedbackType: "incorrect_or_incomplete",
      userDetails: "This is too certain and should show boundaries."
    });

    expect(guidance.correctionKind).toBe("too_certain");
    expect(
      applyCorrectionGuidance(
        {
          summary: "Prepare with evidence.",
          appliedGuidance: [],
          boundaries: []
        },
        [
          {
            structuredGuidance: guidance.structuredGuidance,
            status: "active"
          }
        ]
      ).boundaries
    ).toContain(guidance.structuredGuidance);
  });
});
