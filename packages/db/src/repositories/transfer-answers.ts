import type {
  BrandedId,
  TransferAnswer,
  TransferQuestion
} from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

import { RepositoryError } from "./errors.js";

export interface TransferAnswerRepository {
  createQuestion(workspaceId: BrandedId<"ws">, questionText: string): Promise<TransferQuestion>;
  saveAnswer(answer: TransferAnswer): Promise<TransferAnswer>;
  getQuestion(questionId: BrandedId<"q">): Promise<TransferQuestion>;
  getAnswer(questionId: BrandedId<"q">): Promise<TransferAnswer>;
  updateQuestionStatus(questionId: BrandedId<"q">, answerStatus: TransferQuestion["answerStatus"]): Promise<TransferQuestion>;
}

export class InMemoryTransferAnswerRepository implements TransferAnswerRepository {
  private readonly questions = new Map<BrandedId<"q">, TransferQuestion>();
  private readonly answersByQuestion = new Map<BrandedId<"q">, TransferAnswer>();

  async createQuestion(workspaceId: BrandedId<"ws">, questionText: string): Promise<TransferQuestion> {
    const question: TransferQuestion = {
      id: createId("q"),
      workspaceId,
      questionText,
      answerStatus: "answer_generating",
      createdAt: new Date().toISOString()
    };
    this.questions.set(question.id, question);
    return question;
  }

  async saveAnswer(answer: TransferAnswer): Promise<TransferAnswer> {
    this.answersByQuestion.set(answer.questionId, answer);
    await this.updateQuestionStatus(
      answer.questionId,
      answer.answerMode === "no_answer" ? "evidence_gap_recorded" : "answer_complete"
    );
    return answer;
  }

  async getQuestion(questionId: BrandedId<"q">): Promise<TransferQuestion> {
    const question = this.questions.get(questionId);
    if (!question) {
      throw new RepositoryError("not_found", `Transfer question not found: ${questionId}`);
    }
    return question;
  }

  async getAnswer(questionId: BrandedId<"q">): Promise<TransferAnswer> {
    const answer = this.answersByQuestion.get(questionId);
    if (!answer) {
      throw new RepositoryError("not_found", `Transfer answer not found for question: ${questionId}`);
    }
    return answer;
  }

  async updateQuestionStatus(
    questionId: BrandedId<"q">,
    answerStatus: TransferQuestion["answerStatus"]
  ): Promise<TransferQuestion> {
    const question = await this.getQuestion(questionId);
    const updated = { ...question, answerStatus };
    this.questions.set(questionId, updated);
    return updated;
  }
}
