import type { AnswerMode, BrandedId, RecordEvidenceGapInput } from "@persona-agent/contracts";

export interface BuildEvidenceGapDraftInput {
  workspaceId: BrandedId<"ws">;
  questionId: BrandedId<"q">;
  questionText: string;
}

export function normalizeEvidenceGapQuestion(questionText: string): string {
  return questionText
    .trim()
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}\s]+/gu, "")
    .replace(/\s+/g, " ");
}

export function shouldRecordEvidenceGap(answerMode: AnswerMode): boolean {
  return answerMode === "no_answer";
}

export function buildEvidenceGapDraft(input: BuildEvidenceGapDraftInput): RecordEvidenceGapInput {
  return {
    workspaceId: input.workspaceId,
    questionId: input.questionId,
    questionText: input.questionText,
    normalizedQuestion: normalizeEvidenceGapQuestion(input.questionText),
    answerMode: "no_answer",
    status: "open"
  };
}
