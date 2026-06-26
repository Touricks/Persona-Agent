import type { CorrectionGuidance, FeedbackType } from "@persona-agent/contracts";
import {
  defaultCorrectionGuidance,
  tooCertainCorrectionGuidance,
  wrongEvidenceCorrectionGuidance
} from "@persona-agent/ai";

export interface FeedbackClassifierInput {
  feedbackType: FeedbackType;
  userDetails: string;
}

export type ClassifiedCorrection = Pick<CorrectionGuidance, "correctionKind" | "structuredGuidance">;

export function classifyFeedbackToCorrection(input: FeedbackClassifierInput): ClassifiedCorrection {
  if (/certain|确定|边界|boundary/i.test(input.userDetails)) {
    return {
      correctionKind: "too_certain",
      structuredGuidance: tooCertainCorrectionGuidance
    };
  }
  if (/evidence|证据|cite|引用/i.test(input.userDetails)) {
    return {
      correctionKind: "wrong_evidence",
      structuredGuidance: wrongEvidenceCorrectionGuidance
    };
  }
  return {
    correctionKind: input.feedbackType === "style_or_tone" ? "tone_or_boundary" : "other",
    structuredGuidance: input.userDetails || defaultCorrectionGuidance
  };
}
