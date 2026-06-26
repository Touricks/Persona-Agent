import type {
  AttitudeCard,
  BrandedId,
  CanonicalTimelineMessage,
  CorrectionGuidance,
  EvidenceGap,
  EvidenceSpan,
  OrientationAssumptions,
  PersonalityDimensionSet,
  PersonalityMemoryExtractionOutput,
  SpeakerBindingInput
} from "@persona-agent/contracts";

import type { AiPromptTemplate, LlmStructuredRequest } from "../provider/provider.js";
import { buildRequest } from "./shared.js";

export interface PersonalityMemoryExtractionRequestInput {
  workspaceId: BrandedId<"ws">;
  dimensionSet: PersonalityDimensionSet;
  orientationSnapshot: OrientationAssumptions;
  timelineMessages: CanonicalTimelineMessage[];
  speakerBindings: SpeakerBindingInput[];
  evidenceSpans: EvidenceSpan[];
  attitudeCards: AttitudeCard[];
  corrections: CorrectionGuidance[];
  evidenceGaps: EvidenceGap[];
}

export const personalityMemoryExtractionTemplate: AiPromptTemplate = {
  id: "personality_memory.extraction.v1",
  purpose: "Extract source-linked personality dimension signals and memory entries from career interview evidence.",
  responseName: "personality_memory_extraction",
  temperature: 0,
  metadata: {
    owner: "packages/ai",
    contract: "personalityMemoryExtractionOutputSchema"
  },
  messages: [
    {
      role: "system",
      content: [
        "Return JSON matching personalityMemoryExtractionOutputSchema.",
        "Extract only from career-interview source evidence and reviewed attitude cards.",
        "MBTI/OCEAN self and target orientation are user-provided assumptions for retrieval metadata only.",
        "Never create memory facts from orientation alone.",
        "Every memory entry must cite at least one attitude_card sourceRef and include dimension:, behavior:, and retrieval: graphHints.",
        "Every signal must cite evidenceSpanIds and keep conflicts between declared orientation and observed behavior explicit."
      ].join(" ")
    }
  ]
};

export function buildPersonalityMemoryExtractionRequest(
  input: PersonalityMemoryExtractionRequestInput
): LlmStructuredRequest {
  return buildRequest(personalityMemoryExtractionTemplate, input);
}

export type PersonalityMemoryExtractionStructuredOutput = PersonalityMemoryExtractionOutput;
