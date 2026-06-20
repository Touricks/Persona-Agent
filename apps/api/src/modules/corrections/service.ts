import type { BrandedId, CreateFeedbackRequest } from "@persona-agent/contracts";
import {
  correctionGuidanceIdSchema,
  createFeedbackResponseSchema,
  listCorrectionGuidanceResponseSchema,
  transferAnswerIdSchema,
  workspaceIdSchema
} from "@persona-agent/contracts";
import {
  InMemoryCorrectionGuidanceRepository,
  RepositoryError,
  type CorrectionGuidanceRepository
} from "@persona-agent/db";
import { classifyFeedbackToCorrection } from "@persona-agent/persona-core";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface CorrectionService {
  createFeedback(workspaceId: string, answerId: string, request: CreateFeedbackRequest): Promise<unknown>;
  list(workspaceId: string): Promise<unknown>;
  revoke(workspaceId: string, correctionId: string): Promise<unknown>;
}

export interface CorrectionServiceOptions {
  corrections?: CorrectionGuidanceRepository;
  onMemoryWriteQueued?: (workspaceId: BrandedId<"ws">) => void;
}

export function createCorrectionService(options: CorrectionServiceOptions = {}): CorrectionService {
  const corrections = options.corrections ?? new InMemoryCorrectionGuidanceRepository();

  return {
    async createFeedback(workspaceId: string, answerId: string, request: CreateFeedbackRequest) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsedAnswerId = parseAnswerId(answerId);
      const guidance = classifyFeedbackToCorrection(request);
      const saved = await corrections.createFeedbackWithGuidance(parsedWorkspaceId, parsedAnswerId, request, guidance);
      options.onMemoryWriteQueued?.(parsedWorkspaceId);
      return createFeedbackResponseSchema.parse({
        feedbackEventId: saved.feedback.id,
        correctionGuidanceId: saved.correction.id,
        workflowStatus: "correction_available"
      });
    },

    async list(workspaceId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      return listCorrectionGuidanceResponseSchema.parse({
        corrections: await corrections.list(parsedWorkspaceId)
      });
    },

    async revoke(workspaceId: string, correctionId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const parsedCorrectionId = parseCorrectionId(correctionId);
      return mapRepositoryError(() => corrections.revoke(parsedWorkspaceId, parsedCorrectionId));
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

function parseAnswerId(answerId: string): BrandedId<"ans"> {
  const parsed = transferAnswerIdSchema.safeParse(answerId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Answer id must be an ans_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}

function parseCorrectionId(correctionId: string): BrandedId<"corr"> {
  const parsed = correctionGuidanceIdSchema.safeParse(correctionId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Correction id must be a corr_ prefixed id.", 400, "revise_input");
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
