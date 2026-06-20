import type { BrandedId, TransferAnswer } from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

import { chooseAnswerMode } from "./answer-mode-policy.js";
import type { RetrievalResult } from "../retrieval/postgres-retrieval-policy.js";

export interface ComposeTransferAnswerInput {
  workspaceId: BrandedId<"ws">;
  questionId: BrandedId<"q">;
  retrieval: RetrievalResult;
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
    summary:
      answerMode === "no_answer"
        ? "I do not have enough reviewed evidence to answer this safely."
        : "Based on reviewed patterns, prepare by collecting concrete evidence first, then adapt the guidance to the current situation.",
    directEvidence: answerMode === "no_answer" ? [] : input.retrieval.evidenceSpans.map((span) => span.quote),
    appliedGuidance:
      answerMode === "no_answer"
        ? []
        : input.retrieval.cards.map((card) => card.userEditedClaim ?? card.claim),
    boundaries:
      answerMode === "no_answer"
        ? ["No reviewed cards or source evidence support this question yet."]
        : ["Evidence supports judgment style transfer, not guaranteed outcomes."],
    usedCardIds,
    citedEvidenceSpanIds,
    providerTraceRef: null,
    createdAt: new Date().toISOString()
  };
}
