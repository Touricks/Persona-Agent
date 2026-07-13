// Persona Chat API service for target discovery-backed session creation.
import {
  personaChatMessageListResponseSchema,
  personaChatMessageContextResponseSchema,
  personaChatResponseStatusSchema,
  personaChatSessionDetailResponseSchema,
  personaChatSessionListResponseSchema,
  sendPersonaChatMessageRequestSchema,
  sendPersonaChatMessageResponseSchema,
  startPersonaChatSessionResponseSchema,
  type PersonaChatMessageListResponse,
  type PersonaChatMessageContextResponse,
  type PersonaChatResponseStatus,
  type PersonaChatSessionDetailResponse,
  type PersonaChatSessionListResponse,
  type SendPersonaChatMessageRequest,
  type SendPersonaChatMessageResponse,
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
      // E6 (ADR-003 A1): request-shape validation precedes resource-state checks — roleplay
      // requires the played role id (zero free text; registry-selected).
      if (request.interlocutorMode === "roleplay" && request.counterpartRoleId === undefined) {
        throw new ApiError(400, "ROLEPLAY_COUNTERPART_REQUIRED", "Roleplay sessions require the played counterpartRoleId.");
      }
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
        ...(request.title === undefined ? {} : { title: request.title }),
        ...(request.interlocutorMode === undefined ? {} : { interlocutorMode: request.interlocutorMode }),
        ...(request.counterpartRoleId === undefined ? {} : { counterpartRoleId: request.counterpartRoleId })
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

  // Lists durable Persona Chat sessions for a workspace.
  async listSessions(workspaceId: string): Promise<PersonaChatSessionListResponse> {
    try {
      return personaChatSessionListResponseSchema.parse(await this.personaChatTraceRepository.listPersonaChatSessions(workspaceId));
    } catch (error) {
      throw mapPersonaChatServiceError(error);
    }
  }

  // Reads one durable Persona Chat session detail.
  async getSessionDetail(workspaceId: string, sessionId: string): Promise<PersonaChatSessionDetailResponse> {
    try {
      return personaChatSessionDetailResponseSchema.parse(
        await this.personaChatTraceRepository.getPersonaChatSessionDetail({ workspaceId, sessionId })
      );
    } catch (error) {
      throw mapPersonaChatServiceError(error);
    }
  }

  // Lists persisted Persona Chat messages for one session.
  async listMessages(workspaceId: string, sessionId: string): Promise<PersonaChatMessageListResponse> {
    try {
      return personaChatMessageListResponseSchema.parse(await this.personaChatTraceRepository.listPersonaChatMessages({ workspaceId, sessionId }));
    } catch (error) {
      throw mapPersonaChatServiceError(error);
    }
  }

  // Persists a user message and creates the durable chat-response outbox intent.
  async sendMessage(
    workspaceId: string,
    sessionId: string,
    request: SendPersonaChatMessageRequest
  ): Promise<SendPersonaChatMessageResponse> {
    try {
      const parsed = sendPersonaChatMessageRequestSchema.parse(request);

      return sendPersonaChatMessageResponseSchema.parse(
        await this.personaChatTraceRepository.appendUserMessageAndEnqueueReply({
          workspaceId,
          sessionId,
          messageText: parsed.messageText
        })
      );
    } catch (error) {
      throw mapPersonaChatServiceError(error);
    }
  }

  // Reads durable response-generation status for one user message.
  async getResponseStatus(workspaceId: string, sessionId: string, userMessageId: string): Promise<PersonaChatResponseStatus> {
    try {
      return personaChatResponseStatusSchema.parse(
        await this.personaChatTraceRepository.getPersonaChatResponseStatus({ workspaceId, sessionId, userMessageId })
      );
    } catch (error) {
      throw mapPersonaChatServiceError(error);
    }
  }

  // Dedicated business-page context for a selected user message. This explicitly replaces the prior
  // dependency on the legacy Trace Console detail and carries no model input/output or trace envelope.
  async getMessageContext(workspaceId: string, sessionId: string, userMessageId: string): Promise<PersonaChatMessageContextResponse> {
    try {
      return personaChatMessageContextResponseSchema.parse(
        await this.personaChatTraceRepository.getPersonaChatMessageContext({ workspaceId, sessionId, userMessageId })
      );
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
    if (error.code === "CHAT_SESSION_NOT_FOUND" || error.code === "CHAT_MESSAGE_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }
    if (error.code === "PERSONA_CHAT_SESSION_NOT_ACTIVE" || error.code === "PERSONA_CHAT_TARGET_NOT_READY") {
      return new ApiError(400, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
