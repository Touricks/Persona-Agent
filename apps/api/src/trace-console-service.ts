// Trace Console API service for read-only audit views over persisted product traces.
import {
  traceConsoleChatDetailResponseSchema,
  traceConsoleOverviewResponseSchema,
  traceConsoleProfileBuildDetailResponseSchema,
  type TraceConsoleChatDetailResponse,
  type TraceConsoleOverviewResponse,
  type TraceConsoleProfileBuildDetailResponse
} from "@persona-memory/contracts";
import { TraceConsoleRepository, TraceConsoleRepositoryError } from "@persona-memory/db";
import { ApiError } from "./errors";

export interface TraceConsoleServiceDependencies {
  traceConsoleRepository: TraceConsoleRepository;
}

export class TraceConsoleService {
  private readonly traceConsoleRepository: TraceConsoleRepository;

  // Creates the Trace Console service with repository dependencies.
  constructor(dependencies: TraceConsoleServiceDependencies) {
    this.traceConsoleRepository = dependencies.traceConsoleRepository;
  }

  // Reads workspace-level Trace Console summaries.
  async getWorkspaceTraceOverview(workspaceId: string, limit?: number): Promise<TraceConsoleOverviewResponse> {
    try {
      const response = await this.traceConsoleRepository.getWorkspaceTraceOverview(
        limit === undefined ? { workspaceId } : { workspaceId, limit }
      );

      return traceConsoleOverviewResponseSchema.parse(response);
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }

  // Reads the detailed trace for one profile build run.
  async getProfileBuildTrace(workspaceId: string, profileBuildRunId: string): Promise<TraceConsoleProfileBuildDetailResponse> {
    try {
      const response = await this.traceConsoleRepository.getProfileBuildTrace({ workspaceId, profileBuildRunId });

      return traceConsoleProfileBuildDetailResponseSchema.parse(response);
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }

  // Reads the detailed trace for one Persona Chat session or user message.
  async getPersonaChatTrace(workspaceId: string, sessionId: string, userMessageId?: string): Promise<TraceConsoleChatDetailResponse> {
    try {
      const response = await this.traceConsoleRepository.getPersonaChatTrace(
        userMessageId === undefined ? { workspaceId, sessionId } : { workspaceId, sessionId, userMessageId }
      );

      return traceConsoleChatDetailResponseSchema.parse(response);
    } catch (error) {
      throw mapTraceConsoleServiceError(error);
    }
  }
}

// Maps Trace Console repository failures into typed API errors.
function mapTraceConsoleServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof TraceConsoleRepositoryError) {
    if (
      error.code === "WORKSPACE_NOT_FOUND" ||
      error.code === "PROFILE_BUILD_RUN_NOT_FOUND" ||
      error.code === "CHAT_SESSION_NOT_FOUND" ||
      error.code === "CHAT_MESSAGE_NOT_FOUND"
    ) {
      return new ApiError(404, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
