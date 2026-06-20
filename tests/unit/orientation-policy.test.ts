import { describe, expect, it } from "vitest";

import {
  buildOrientationAssumptionNotice,
  normalizeOrientationAssumptions,
  resolveOrientationInfluence
} from "@persona-agent/persona-core";

describe("orientation assumption policy", () => {
  it("normalizes blank orientation fields while preserving the assumption label", () => {
    expect(
      normalizeOrientationAssumptions({
        selfOrientation: " INTJ ",
        targetOrientation: " ",
        orientationNotes: "  Treat as hypothesis only  "
      })
    ).toEqual({
      selfOrientation: "INTJ",
      targetOrientation: undefined,
      orientationNotes: "Treat as hypothesis only",
      assumptionLabel: "user_provided_assumption",
      evidenceOverrideAllowed: false
    });
  });

  it("keeps orientation from overriding missing evidence or no-answer policy", () => {
    const orientation = normalizeOrientationAssumptions({
      targetOrientation: "ENTJ",
      orientationNotes: "Prefers decisive answers"
    });

    expect(resolveOrientationInfluence({ orientation, answerMode: "no_answer", hasReviewedEvidence: false })).toEqual({
      state: "blocked_by_missing_evidence",
      canShapeTone: false,
      canChangeAnswerMode: false
    });
  });

  it("allows orientation only as a labeled context hint when reviewed evidence exists", () => {
    const orientation = normalizeOrientationAssumptions({
      targetOrientation: "OCEAN high openness"
    });

    expect(resolveOrientationInfluence({ orientation, answerMode: "bounded", hasReviewedEvidence: true })).toEqual({
      state: "context_only",
      canShapeTone: true,
      canChangeAnswerMode: false
    });
    expect(buildOrientationAssumptionNotice(orientation)).toContain("user-provided assumption");
  });
});
