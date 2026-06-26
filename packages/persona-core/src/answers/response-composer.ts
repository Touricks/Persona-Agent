import type { BrandedId, MemoryEntry, PersonalitySignal, TransferAnswer } from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";
import {
  buildTransferAnswerExpressionRequest,
  defaultBoundedAnswerSummary,
  defaultBoundedBoundary,
  defaultNoAnswerBoundary,
  defaultNoAnswerSummary,
  parseStructuredProviderOutput,
  providerTransferAnswerOutputSchema,
  type LlmProvider
} from "@persona-agent/ai";

import { DomainError } from "../domain-error.js";
import { chooseAnswerMode } from "./answer-mode-policy.js";
import type { RetrievalResult } from "../retrieval/postgres-retrieval-policy.js";

export interface ComposeTransferAnswerInput {
  workspaceId: BrandedId<"ws">;
  questionId: BrandedId<"q">;
  retrieval: RetrievalResult;
}

export interface ComposeTransferAnswerWithProviderInput extends ComposeTransferAnswerInput {
  questionText: string;
  provider: LlmProvider;
  activeGuidance?: Array<{ structuredGuidance: string }>;
  memoryEntries?: Pick<MemoryEntry, "content" | "sourceRefs">[];
  personalitySignals?: Pick<
    PersonalitySignal,
    "dimension" | "observedDirection" | "subjectRole" | "confidence" | "evidenceSpanIds"
  >[];
}

export function composeTransferAnswer(input: ComposeTransferAnswerInput): TransferAnswer {
  const answerMode = chooseAnswerMode(input.retrieval);
  const usedCardIds = answerMode === "no_answer" ? [] : input.retrieval.cards.map((card) => card.id);
  const citedEvidenceSpanIds =
    answerMode === "no_answer" ? [] : input.retrieval.evidenceSpans.map((span) => span.id);

  return {
    id: createId("ans"),
    workspaceId: input.workspaceId,
    questionId: input.questionId,
    answerMode,
    summary: answerMode === "no_answer" ? defaultNoAnswerSummary : defaultBoundedAnswerSummary,
    directEvidence: answerMode === "no_answer" ? [] : input.retrieval.evidenceSpans.map((span) => span.quote),
    appliedGuidance:
      answerMode === "no_answer"
        ? []
        : input.retrieval.cards.map((card) => card.userEditedClaim ?? card.claim),
    boundaries:
      answerMode === "no_answer"
        ? [defaultNoAnswerBoundary]
        : [defaultBoundedBoundary],
    usedCardIds,
    citedEvidenceSpanIds,
    providerTraceRef: null,
    createdAt: new Date().toISOString()
  };
}

export async function composeTransferAnswerWithProvider(
  input: ComposeTransferAnswerWithProviderInput
): Promise<TransferAnswer> {
  const baseAnswer = composeTransferAnswer(input);
  const trace = await input.provider.generateStructured(
    buildTransferAnswerExpressionRequest({
      workspaceId: input.workspaceId,
      questionId: input.questionId,
      questionText: input.questionText,
      answerMode: baseAnswer.answerMode,
      cards: input.retrieval.cards,
      evidenceSpans: input.retrieval.evidenceSpans,
      activeGuidance: input.activeGuidance ?? [],
      memoryEntries: input.memoryEntries ?? [],
      personalitySignals: input.personalitySignals ?? []
    })
  );
  const parsed = parseStructuredProviderOutput(trace, providerTransferAnswerOutputSchema);
  if (!parsed.ok) {
    throw new DomainError(parsed.error.code, parsed.error.message, parsed.error.cause);
  }

  return {
    ...baseAnswer,
    summary: parsed.value.summary,
    providerTraceRef: trace.requestId
  };
}
