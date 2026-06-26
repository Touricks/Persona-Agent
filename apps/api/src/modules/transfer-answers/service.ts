import type { AttitudeCard, BrandedId, EvidenceSpan, GetTransferAnswerResponse, TransferAnswer } from "@persona-agent/contracts";
import {
  attitudeCardSchema,
  askTransferQuestionRequestSchema,
  askTransferQuestionResponseSchema,
  createId,
  evidenceSpanSchema,
  getTransferAnswerResponseSchema,
  transferQuestionIdSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";
import { z } from "zod";
import {
  InMemoryAttitudeCardRepository,
  InMemoryEvidenceGapRepository,
  InMemoryPersonalityRepository,
  InMemoryTransferAnswerRepository,
  RepositoryError,
  type AttitudeCardRepository,
  type EvidenceGapRepository,
  type MemoryRepository,
  type PersonalityRepository,
  type TransferAnswerRepository
} from "@persona-agent/db";
import type { LlmProvider } from "@persona-agent/ai";
import {
  buildEvidenceGapDraft,
  composeTransferAnswerWithProvider,
  MemoryRetriever,
  retrieveUsableEvidence,
  shouldRecordEvidenceGap
} from "@persona-agent/persona-core";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface TransferAnswerService {
  ask(workspaceId: string, input: unknown): Promise<ReturnType<typeof askTransferQuestionResponseSchema.parse>>;
  getAnswer(workspaceId: string, questionId: string): Promise<GetTransferAnswerResponse>;
  preview(workspaceId: string, input: unknown): Promise<TransferAnswer>;
}

export const previewTransferAnswerRequestSchema = z
  .object({
    questionText: z.string().min(1),
    cards: z.array(attitudeCardSchema),
    evidenceSpans: z.array(evidenceSpanSchema)
  })
  .strict();

export interface TransferAnswerServiceOptions {
  attitudeCards?: AttitudeCardRepository;
  evidenceGaps?: EvidenceGapRepository;
  memory?: MemoryRepository;
  personality?: PersonalityRepository;
  provider?: LlmProvider;
  transferAnswers?: TransferAnswerRepository;
}

export function createTransferAnswerService(options: TransferAnswerServiceOptions = {}): TransferAnswerService {
  const attitudeCards = options.attitudeCards ?? new InMemoryAttitudeCardRepository();
  const evidenceGaps = options.evidenceGaps ?? new InMemoryEvidenceGapRepository();
  const memory = options.memory;
  const personality = options.personality ?? new InMemoryPersonalityRepository();
  const transferAnswers = options.transferAnswers ?? new InMemoryTransferAnswerRepository();

  return {
    async ask(workspaceId: string, input: unknown) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsed = askTransferQuestionRequestSchema.parse(input);
      const question = await transferAnswers.createQuestion(parsedWorkspaceId, parsed.questionText);
      const cards = await attitudeCards.listCards(parsedWorkspaceId);
      const evidenceSpans = await attitudeCards.listEvidenceSpans(parsedWorkspaceId);
      const retrieval = retrieveUsableEvidence({
        questionText: parsed.questionText,
        cards,
        evidenceSpans
      });
      const personalityExtraction = await personality.getLatestForWorkspace(parsedWorkspaceId);
      const personalitySignals =
        personalityExtraction.run?.status === "completed" ? personalityExtraction.signals : [];
      const activeMemoryEntries = memory ? await memory.listActiveEntries(parsedWorkspaceId) : [];
      const answer = await composeTransferAnswerWithProvider({
        workspaceId: parsedWorkspaceId,
        questionId: question.id,
        questionText: parsed.questionText,
        provider: requireProvider(options.provider),
        memoryEntries: new MemoryRetriever(activeMemoryEntries).relevantEntries({
          workspaceId: parsedWorkspaceId,
          questionText: parsed.questionText,
          dimensionHints: personalitySignals.map((signal) => `dimension:${signal.dimension}`)
        }),
        personalitySignals,
        retrieval
      });
      await transferAnswers.saveAnswer(answer);
      if (shouldRecordEvidenceGap(answer.answerMode)) {
        await evidenceGaps.recordGap(
          buildEvidenceGapDraft({
            workspaceId: parsedWorkspaceId,
            questionId: question.id,
            questionText: parsed.questionText
          })
        );
      }
      return askTransferQuestionResponseSchema.parse({
        questionId: question.id,
        workflowStatus: "answer_generating",
        answerJobId: createId("job")
      });
    },

    async getAnswer(workspaceId: string, questionId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsedQuestionId = parseQuestionId(questionId);
      const answer = await mapRepositoryError(() => transferAnswers.getAnswer(parsedQuestionId));
      return getTransferAnswerResponseSchema.parse({
        ...answer,
        workspaceId: parsedWorkspaceId,
        workflowStatus: answer.answerMode === "no_answer" ? "evidence_gap_recorded" : "answer_complete"
      });
    },

    async preview(workspaceId: string, input: unknown) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsed = previewTransferAnswerRequestSchema.parse(input);
      return composePreviewAnswer({
        workspaceId: parsedWorkspaceId,
        questionText: parsed.questionText,
        cards: parsed.cards,
        evidenceSpans: parsed.evidenceSpans,
        provider: requireProvider(options.provider)
      });
    }
  };
}

async function composePreviewAnswer(input: {
  workspaceId: BrandedId<"ws">;
  questionText: string;
  cards: AttitudeCard[];
  evidenceSpans: EvidenceSpan[];
  provider: LlmProvider;
}): Promise<TransferAnswer> {
  return composeTransferAnswerWithProvider({
    workspaceId: input.workspaceId,
    questionId: "q_demo",
    questionText: input.questionText,
    provider: input.provider,
    retrieval: retrieveUsableEvidence({
      questionText: input.questionText,
      cards: input.cards,
      evidenceSpans: input.evidenceSpans
    })
  });
}

function parseWorkspaceId(workspaceId: string): BrandedId<"ws"> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Workspace id must be a ws_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}

function parseQuestionId(questionId: string): BrandedId<"q"> {
  const parsed = transferQuestionIdSchema.safeParse(questionId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Question id must be a q_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}

function requireProvider(provider: LlmProvider | undefined): LlmProvider {
  if (provider) {
    return provider;
  }
  throw new WorkspaceServiceError(
    "provider_failed",
    "Transfer answers require a configured LLM provider from the API runtime.",
    503,
    "retry_later"
  );
}

async function mapRepositoryError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof RepositoryError) {
      throw new WorkspaceServiceError(error.code === "not_found" ? "not_found" : "internal_error", error.message, 404, "revise_input");
    }
    throw error;
  }
}
