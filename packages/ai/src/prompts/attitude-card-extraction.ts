import type { BrandedId, CanonicalTimelineMessage, SpeakerBindingInput } from "@persona-agent/contracts";

import type { AiPromptTemplate, LlmStructuredRequest } from "../provider/provider.js";
import { buildRequest } from "./shared.js";

export interface AttitudeCardExtractionRequestInput {
  workspaceId: BrandedId<"ws"> | string;
  sourceDocumentId: BrandedId<"src"> | string;
  timelineMessages: CanonicalTimelineMessage[];
  speakerBindings: SpeakerBindingInput[];
}

export const attitudeCardExtractionTemplate: AiPromptTemplate = {
  id: "attitude_card.extraction.v1",
  purpose: "Extract candidate attitude cards from bound ideal_role evidence while preserving source references.",
  responseName: "attitude_card_extraction",
  temperature: 0.1,
  metadata: {
    owner: "packages/ai",
    contract: "attitudeCardSchema"
  },
  messages: [
    {
      role: "system",
      content:
        "Extract concise candidate persona attitude cards from reviewed source messages. Preserve source ids and speaker labels. Do not invent evidence."
    }
  ]
};

export function buildAttitudeCardExtractionRequest(
  input: AttitudeCardExtractionRequestInput
): LlmStructuredRequest {
  return buildRequest(attitudeCardExtractionTemplate, input);
}
