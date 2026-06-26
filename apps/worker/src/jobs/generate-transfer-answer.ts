import type {
  AttitudeCardRepository,
  CorrectionGuidanceRepository,
  EvidenceGapRepository,
  MemoryRepository,
  PersonalityRepository,
  TransferAnswerRepository
} from "@persona-agent/db";
import type { LlmProvider } from "@persona-agent/ai";
import { generateTransferAnswerJobPayloadSchema } from "@persona-agent/contracts";
import {
  applyCorrectionGuidance,
  buildEvidenceGapDraft,
  composeTransferAnswerWithProvider,
  MemoryRetriever,
  retrieveUsableEvidence,
  shouldRecordEvidenceGap
} from "@persona-agent/persona-core";

export interface GenerateTransferAnswerJobDependencies {
  attitudeCards: AttitudeCardRepository;
  corrections?: CorrectionGuidanceRepository;
  evidenceGaps?: EvidenceGapRepository;
  memory?: MemoryRepository;
  personality?: PersonalityRepository;
  provider?: LlmProvider;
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
  const activeCorrections = dependencies.corrections ? await dependencies.corrections.listActive(parsed.workspaceId) : [];
  const activeMemoryEntries = dependencies.memory ? await dependencies.memory.listActiveEntries(parsed.workspaceId) : [];
  const personalityExtraction = dependencies.personality
    ? await dependencies.personality.getLatestForWorkspace(parsed.workspaceId)
    : { run: null, signals: [] };
  const personalitySignals =
    personalityExtraction.run?.status === "completed" ? personalityExtraction.signals : [];
  const memoryEntries = new MemoryRetriever(activeMemoryEntries).relevantEntries({
    workspaceId: parsed.workspaceId,
    questionText: question.questionText,
    dimensionHints: personalitySignals.map((signal) => `dimension:${signal.dimension}`)
  });
  const baseAnswer = await composeTransferAnswerWithProvider({
    workspaceId: parsed.workspaceId,
    questionId: parsed.questionId,
    questionText: question.questionText,
    provider: requireProvider(dependencies.provider),
    activeGuidance: activeCorrections,
    memoryEntries,
    personalitySignals,
    retrieval
  });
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

function requireProvider(provider: LlmProvider | undefined): LlmProvider {
  if (provider) {
    return provider;
  }
  throw new Error("provider-unavailable: transfer answer worker requires provider injection from runtime");
}
