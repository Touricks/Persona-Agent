import { z } from "zod";
import type {
  AnswerMode,
  AttitudeCard,
  BrandedId,
  EvidenceSpan,
  MemoryEntry,
  PersonalitySignal
} from "@persona-agent/contracts";

import type { AiPromptTemplate, LlmStructuredRequest } from "../provider/provider.js";
import { buildRequest } from "./shared.js";

export interface TransferAnswerExpressionRequestInput {
  workspaceId: BrandedId<"ws"> | string;
  questionId: BrandedId<"q"> | string;
  questionText: string;
  answerMode: AnswerMode;
  cards: AttitudeCard[];
  evidenceSpans: EvidenceSpan[];
  activeGuidance: Array<{ structuredGuidance: string }>;
  memoryEntries: Pick<MemoryEntry, "content" | "sourceRefs">[];
  personalitySignals?: Pick<PersonalitySignal, "dimension" | "observedDirection" | "subjectRole" | "confidence" | "evidenceSpanIds">[];
}

export const providerTransferAnswerOutputSchema = z
  .object({
    summary: z.string().min(1)
  })
  .strict();

export const defaultNoAnswerSummary = "I do not have enough reviewed evidence to answer this safely.";
export const defaultBoundedAnswerSummary =
  "Based on reviewed patterns, prepare by collecting concrete evidence first, then adapt the guidance to the current situation.";
export const defaultNoAnswerBoundary = "No reviewed cards or source evidence support this question yet.";
export const defaultBoundedBoundary = "Evidence supports judgment style transfer, not guaranteed outcomes.";

export const transferAnswerExpressionTemplate: AiPromptTemplate = {
  id: "transfer_answer.expression.v1",
  purpose: "Generate the natural-language transfer answer expression from already selected evidence and policy mode.",
  responseName: "transfer_answer_expression",
  temperature: 0.2,
  metadata: {
    owner: "packages/ai",
    contract: "providerTransferAnswerOutputSchema"
  },
  messages: [
    {
      role: "system",
      content:
        "Write only a JSON object with a non-empty summary string. Use the provided answerMode, evidence, corrections, and memory entries. Do not add uncited facts."
    }
  ]
};

export function buildTransferAnswerExpressionRequest(
  input: TransferAnswerExpressionRequestInput
): LlmStructuredRequest {
  return buildRequest(transferAnswerExpressionTemplate, {
    ...input,
    evidenceRule:
      "The caller, not the model, selects usable cards, cited evidence ids, and no-answer mode. The model only writes the summary."
  });
}
