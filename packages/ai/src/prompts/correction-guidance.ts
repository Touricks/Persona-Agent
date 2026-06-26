import type {
  AnswerContextSnapshot,
  BrandedId,
  FeedbackType
} from "@persona-agent/contracts";

import type { AiPromptTemplate, LlmStructuredRequest } from "../provider/provider.js";
import { buildRequest } from "./shared.js";

export interface CorrectionGuidanceRequestInput {
  workspaceId: BrandedId<"ws"> | string;
  answerId: BrandedId<"ans"> | string;
  feedbackType: FeedbackType;
  userDetails: string;
  answerContextSnapshot: AnswerContextSnapshot;
}

export const correctionGuidanceTemplate: AiPromptTemplate = {
  id: "correction_guidance.v1",
  purpose: "Derive structured correction guidance from user feedback and the answer snapshot.",
  responseName: "correction_guidance",
  temperature: 0,
  metadata: {
    owner: "packages/ai",
    contract: "correctionGuidanceSchema"
  },
  messages: [
    {
      role: "system",
      content:
        "Return correction guidance grounded in the user feedback and answer snapshot. Do not rewrite original source material."
    }
  ]
};

export const tooCertainCorrectionGuidance = "State uncertainty explicitly and cite answer boundaries.";
export const wrongEvidenceCorrectionGuidance =
  "Use only cited evidence spans and explain unsupported claims as boundaries.";
export const defaultCorrectionGuidance = "Revise later answers according to this feedback.";

export function buildCorrectionGuidanceRequest(input: CorrectionGuidanceRequestInput): LlmStructuredRequest {
  return buildRequest(correctionGuidanceTemplate, input);
}
