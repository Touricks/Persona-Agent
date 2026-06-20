import type { BrandedId, GetTransferAnswerResponse } from "@persona-agent/contracts";
import {
  askTransferQuestionRequestSchema,
  askTransferQuestionResponseSchema,
  createId,
  getTransferAnswerResponseSchema,
  transferQuestionIdSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";
import {
  InMemoryAttitudeCardRepository,
  InMemoryEvidenceGapRepository,
  InMemoryTransferAnswerRepository,
  RepositoryError,
  type AttitudeCardRepository,
  type EvidenceGapRepository,
  type TransferAnswerRepository
} from "@persona-agent/db";
import { buildEvidenceGapDraft, composeTransferAnswer, retrieveUsableEvidence, shouldRecordEvidenceGap } from "@persona-agent/persona-core";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface TransferAnswerService {
  ask(workspaceId: string, input: unknown): Promise<ReturnType<typeof askTransferQuestionResponseSchema.parse>>;
  getAnswer(workspaceId: string, questionId: string): Promise<GetTransferAnswerResponse>;
}

export interface TransferAnswerServiceOptions {
  attitudeCards?: AttitudeCardRepository;
  evidenceGaps?: EvidenceGapRepository;
  transferAnswers?: TransferAnswerRepository;
}

export function createTransferAnswerService(options: TransferAnswerServiceOptions = {}): TransferAnswerService {
  const attitudeCards = options.attitudeCards ?? new InMemoryAttitudeCardRepository();
  const evidenceGaps = options.evidenceGaps ?? new InMemoryEvidenceGapRepository();
  const transferAnswers = options.transferAnswers ?? new InMemoryTransferAnswerRepository();

  return {
    async ask(workspaceId: string, input: unknown) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsed = askTransferQuestionRequestSchema.parse(input);
      const question = await transferAnswers.createQuestion(parsedWorkspaceId, parsed.questionText);
      const cards = await attitudeCards.listCards(parsedWorkspaceId);
      const evidenceSpans = await attitudeCards.listEvidenceSpans(parsedWorkspaceId);
      const answer = composeTransferAnswer({
        workspaceId: parsedWorkspaceId,
        questionId: question.id,
        retrieval: retrieveUsableEvidence({
          questionText: parsed.questionText,
          cards,
          evidenceSpans
        })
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
    }
  };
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
