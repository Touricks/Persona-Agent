// Persona Chat API service for target discovery-backed session creation.
import {
  startPersonaChatSessionResponseSchema,
  type StartPersonaChatSessionRequest,
  type StartPersonaChatSessionResponse
} from "@persona-memory/contracts";
import { PersonaChatTraceRepository, PersonaChatTraceRepositoryError } from "@persona-memory/db";
import { ApiError } from "./errors";
import type { ProfilePreviewService } from "./profile-preview-service";

export interface PersonaChatServiceDependencies {
  personaChatTraceRepository: PersonaChatTraceRepository;
  profilePreviewService: ProfilePreviewService;
}

export class PersonaChatService {
  private readonly personaChatTraceRepository: PersonaChatTraceRepository;
  private readonly profilePreviewService: ProfilePreviewService;

  // Creates the Persona Chat service with profile availability and chat persistence dependencies.
  constructor(dependencies: PersonaChatServiceDependencies) {
    this.personaChatTraceRepository = dependencies.personaChatTraceRepository;
    this.profilePreviewService = dependencies.profilePreviewService;
  }

  // Starts a durable Persona Chat session for a target role with an active PersonaDocument.
  async startSession(workspaceId: string, request: StartPersonaChatSessionRequest): Promise<StartPersonaChatSessionResponse> {
    try {
      const preview = await this.profilePreviewService.getProfilePreview({
        workspaceId,
        targetRoleId: request.targetRoleId
      });
      const targetRole = preview.targetRoles.find((role) => role.id === request.targetRoleId);
      if (targetRole === undefined) {
        throw new ApiError(404, "TARGET_ROLE_NOT_FOUND", `Target role '${request.targetRoleId}' was not found.`);
      }
      if (!targetRole.hasActivePersonaDocument || targetRole.activeCommitId === undefined) {
        throw new ApiError(400, "PERSONA_CHAT_TARGET_NOT_READY", `Target role '${request.targetRoleId}' has no active PersonaDocument.`);
      }
      if (request.defaultCommitId !== undefined && request.defaultCommitId !== targetRole.activeCommitId) {
        throw new ApiError(400, "PERSONA_CHAT_TARGET_NOT_READY", "Persona Chat session start requires the target role active commit.");
      }

      const session = await this.personaChatTraceRepository.startPersonaChatSession({
        workspaceId,
        targetRoleId: request.targetRoleId,
        defaultCommitId: targetRole.activeCommitId,
        ...(request.title === undefined ? {} : { title: request.title })
      });

      return startPersonaChatSessionResponseSchema.parse({
        session,
        targetRole,
        activeCommitId: targetRole.activeCommitId
      });
    } catch (error) {
      throw mapPersonaChatServiceError(error);
    }
  }
}

// Maps Persona Chat persistence failures into typed Product API errors.
function mapPersonaChatServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof PersonaChatTraceRepositoryError) {
    if (error.code === "TARGET_ROLE_NOT_FOUND" || error.code === "PERSONA_COMMIT_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
