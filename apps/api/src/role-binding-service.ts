// Role registry and speaker binding API service for user-confirmed role policy.
import {
  confirmSpeakerBindingResponseSchema,
  sourceBindingSummaryListResponseSchema,
  sourceSpeakerListResponseSchema,
  workspaceRoleListResponseSchema,
  workspaceRoleResponseSchema,
  type ConfirmSpeakerBindingRequest,
  type ConfirmSpeakerBindingResponse,
  type CreateWorkspaceRoleRequest,
  type SourceBindingSummaryListResponse,
  type SourceSpeakerListResponse,
  type UpdateWorkspaceRoleRequest,
  type WorkspaceRoleListResponse,
  type WorkspaceRoleResponse
} from "@persona-memory/contracts";
import { RoleRepository, RoleRepositoryError, type ConfirmSourceSpeakerBindingInput } from "@persona-memory/db";
import { ApiError } from "./errors";

export interface RoleBindingServiceDependencies {
  roleRepository: RoleRepository;
}

export class RoleBindingService {
  private readonly roleRepository: RoleRepository;

  // Creates the role binding service with repository dependencies.
  constructor(dependencies: RoleBindingServiceDependencies) {
    this.roleRepository = dependencies.roleRepository;
  }

  // Creates a workspace role from explicit user-confirmed role policy.
  async createWorkspaceRole(workspaceId: string, request: CreateWorkspaceRoleRequest): Promise<WorkspaceRoleResponse> {
    try {
      const role = await this.roleRepository.createWorkspaceRole({
        workspaceId,
        displayName: request.displayName,
        aliases: request.aliases ?? [],
        profileClass: request.profileClass
      });

      return workspaceRoleResponseSchema.parse({ role });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Lists workspace roles for the registry UI/API.
  async listWorkspaceRoles(workspaceId: string): Promise<WorkspaceRoleListResponse> {
    try {
      const roles = await this.roleRepository.listWorkspaceRoles(workspaceId);

      return workspaceRoleListResponseSchema.parse({ roles });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Lists imported sources with binding progress for the Role Registry UI.
  async listSourceBindingSummaries(workspaceId: string): Promise<SourceBindingSummaryListResponse> {
    try {
      const sources = await this.roleRepository.listSourceBindingSummaries(workspaceId);

      return sourceBindingSummaryListResponseSchema.parse({ sources });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Updates user-owned role fields and role profile class.
  async updateWorkspaceRole(
    workspaceId: string,
    roleId: string,
    request: UpdateWorkspaceRoleRequest
  ): Promise<WorkspaceRoleResponse> {
    if (request.displayName === undefined && request.aliases === undefined && request.profileClass === undefined) {
      throw new ApiError(400, "ROLE_UPDATE_EMPTY", "Role update must include at least one field.");
    }

    try {
      const role = await this.roleRepository.updateWorkspaceRole(buildUpdateWorkspaceRoleInput(workspaceId, roleId, request));

      return workspaceRoleResponseSchema.parse({ role });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Lists source-local speakers and existing bindings for a source document.
  async listSourceSpeakers(workspaceId: string, sourceDocumentId: string): Promise<SourceSpeakerListResponse> {
    try {
      const [sourceSpeakers, bindings] = await Promise.all([
        this.roleRepository.listSourceSpeakers(workspaceId, sourceDocumentId),
        this.roleRepository.listSourceSpeakerBindings(workspaceId, sourceDocumentId)
      ]);

      return sourceSpeakerListResponseSchema.parse({ sourceSpeakers, bindings });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Confirms a source speaker binding action.
  async confirmSpeakerBinding(
    workspaceId: string,
    sourceDocumentId: string,
    request: ConfirmSpeakerBindingRequest
  ): Promise<ConfirmSpeakerBindingResponse> {
    try {
      const result = await this.roleRepository.confirmSourceSpeakerBinding(
        buildConfirmSourceSpeakerBindingInput(workspaceId, sourceDocumentId, request)
      );

      return confirmSpeakerBindingResponseSchema.parse(result);
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }
}

// Builds an exact-optional repository update input.
function buildUpdateWorkspaceRoleInput(
  workspaceId: string,
  roleId: string,
  request: UpdateWorkspaceRoleRequest
): Parameters<RoleRepository["updateWorkspaceRole"]>[0] {
  const input: Parameters<RoleRepository["updateWorkspaceRole"]>[0] = { workspaceId, roleId };

  if (request.displayName !== undefined) {
    input.displayName = request.displayName;
  }
  if (request.aliases !== undefined) {
    input.aliases = request.aliases;
  }
  if (request.profileClass !== undefined) {
    input.profileClass = request.profileClass;
  }

  return input;
}

// Builds an exact-optional repository binding input from a parsed API request.
function buildConfirmSourceSpeakerBindingInput(
  workspaceId: string,
  sourceDocumentId: string,
  request: ConfirmSpeakerBindingRequest
): ConfirmSourceSpeakerBindingInput {
  const input: ConfirmSourceSpeakerBindingInput = {
    workspaceId,
    sourceDocumentId,
    sourceSpeakerId: request.sourceSpeakerId,
    action: request.action
  };

  if (request.workspaceRoleId !== undefined) {
    input.workspaceRoleId = request.workspaceRoleId;
  }
  if (request.newRole !== undefined) {
    input.newRole = {
      displayName: request.newRole.displayName,
      aliases: request.newRole.aliases ?? [],
      profileClass: request.newRole.profileClass
    };
  }

  return input;
}

// Maps role repository failures into typed API errors.
function mapRoleBindingServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof RoleRepositoryError) {
    if (error.code === "INVALID_BINDING_REQUEST") {
      return new ApiError(400, error.code, error.message);
    }

    return new ApiError(404, error.code, error.message);
  }

  throw error;
}
