import type {
  AttitudeCardRepository,
  CorrectionGuidanceRepository,
  EvidenceGapRepository,
  MemoryRepository,
  TransferAnswerRepository
} from "@persona-agent/db";
import { generateTransferAnswerJobPayloadSchema } from "@persona-agent/contracts";
import {
  applyCorrectionGuidance,
  buildEvidenceGapDraft,
  composeTransferAnswer,
  retrieveUsableEvidence,
  shouldRecordEvidenceGap
} from "@persona-agent/persona-core";

export interface GenerateTransferAnswerJobDependencies {
  attitudeCards: AttitudeCardRepository;
  corrections?: CorrectionGuidanceRepository;
  evidenceGaps?: EvidenceGapRepository;
  memory?: MemoryRepository;
  transferAnswers: TransferAnswerRepository;
}

export async function runGenerateTransferAnswerJob(
  payload: unknown,
  dependencies: GenerateTransferAnswerJobDependencies
) {
  const parsed = generateTransferAnswerJobPayloadSchema.parse(payload);
  const question = await dependencies.transferAnswers.getQuestion(parsed.questionId);
  const cards = await dependencies.attitudeCards.listCards(parsed.workspaceId);
  const evidenceSpans = await dependencies.attitudeCards.listEvidenceSpans(parsed.workspaceId);
  const retrieval = retrieveUsableEvidence({
    questionText: question.questionText,
    cards,
    evidenceSpans
  });
  const baseAnswer = composeTransferAnswer({
    workspaceId: parsed.workspaceId,
    questionId: parsed.questionId,
    retrieval
  });
  const activeCorrections = dependencies.corrections ? await dependencies.corrections.listActive(parsed.workspaceId) : [];
  const memoryEntries = dependencies.memory ? await dependencies.memory.listActiveEntries(parsed.workspaceId) : [];
  const answer = applyCorrectionGuidance(baseAnswer, [
    ...activeCorrections,
    ...memoryEntries.map((entry) => ({ structuredGuidance: entry.content, status: "active" as const }))
  ]);
  await dependencies.transferAnswers.saveAnswer(answer);
  if (dependencies.evidenceGaps && shouldRecordEvidenceGap(answer.answerMode)) {
    await dependencies.evidenceGaps.recordGap(
      buildEvidenceGapDraft({
        workspaceId: parsed.workspaceId,
        questionId: parsed.questionId,
        questionText: question.questionText
      })
    );
  }
  return {
    workspaceId: parsed.workspaceId,
    questionId: parsed.questionId,
    status: answer.answerMode === "no_answer" ? "evidence_gap_recorded" : "answer_complete",
    answerId: answer.id,
    answerMode: answer.answerMode,
    usedCardIds: answer.usedCardIds,
    citedEvidenceSpanIds: answer.citedEvidenceSpanIds
  };
}
