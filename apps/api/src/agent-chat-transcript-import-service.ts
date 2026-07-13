// Agent Chat transcript import API service for user-confirmed memory update workflow starts.
import {
  agentChatTranscriptImportResultSchema,
  type AgentChatTranscriptImportRequest,
  type AgentChatTranscriptImportResult
} from "@persona-memory/contracts";
import { AgentChatTranscriptImportRepository, AgentChatTranscriptImportRepositoryError } from "@persona-memory/db";
import { runWithWorkspaceModelCallContext } from "@persona-memory/ai/client";
import { ApiError } from "./errors";

export interface AgentChatTranscriptImportServiceDependencies {
  agentChatTranscriptImportRepository: AgentChatTranscriptImportRepository;
}

export class AgentChatTranscriptImportService {
  private readonly agentChatTranscriptImportRepository: AgentChatTranscriptImportRepository;

  // Creates the transcript import service with repository dependencies.
  constructor(dependencies: AgentChatTranscriptImportServiceDependencies) {
    this.agentChatTranscriptImportRepository = dependencies.agentChatTranscriptImportRepository;
  }

  // Imports a Persona Chat transcript for a workspace through the user-owned workflow.
  async importAgentChatTranscript(
    workspaceId: string,
    request: AgentChatTranscriptImportRequest
  ): Promise<AgentChatTranscriptImportResult> {
    try {
      const result = await runWithWorkspaceModelCallContext(
        { workspaceId, origin: { kind: "chat_session.summarize", sessionId: request.sessionId } },
        () =>
          this.agentChatTranscriptImportRepository.importAgentChatTranscript({
            workspaceId,
            sessionId: request.sessionId,
            allowedUpdateOwnerRoleId: request.allowedUpdateOwnerRoleId,
            policyVersion: request.policyVersion,
            promptVersion: request.promptVersion,
            ...(request.sourceDocumentId === undefined ? {} : { sourceDocumentId: request.sourceDocumentId }),
            ...(request.retentionPolicy === undefined ? {} : { retentionPolicy: request.retentionPolicy }),
            ...(request.modelRef === undefined ? {} : { modelRef: request.modelRef })
          })
      );

      return agentChatTranscriptImportResultSchema.parse(result);
    } catch (error) {
      throw mapAgentChatTranscriptImportServiceError(error);
    }
  }
}

// Maps transcript import repository failures into typed API errors.
function mapAgentChatTranscriptImportServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof AgentChatTranscriptImportRepositoryError) {
    if (error.code === "CHAT_SESSION_NOT_FOUND" || error.code === "ALLOWED_OWNER_ROLE_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }
    // E5: summary generation/guard failures are upstream-provider conditions — 502, retryable.
    if (error.code === "CHAT_SUMMARY_GENERATION_FAILED" || error.code === "CHAT_SUMMARY_COPY_REJECTED") {
      return new ApiError(502, error.code, error.message);
    }
    // E6 (ADR-003 A2): roleplay deposition is forbidden at the data layer — 403, not retryable.
    if (error.code === "ROLEPLAY_SESSION_IMPORT_FORBIDDEN") {
      return new ApiError(403, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
