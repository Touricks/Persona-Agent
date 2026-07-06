// Role registry and speaker binding API service for user-confirmed role policy.
import {
  confirmSpeakerBindingResponseSchema,
  saveSpeakerBindingDraftResponseSchema,
  sourceBindingSummaryListResponseSchema,
  sourceSpeakerListResponseSchema,
  workspaceRoleListResponseSchema,
  workspaceRoleResponseSchema,
  type ConfirmSpeakerBindingResponse,
  type CreateWorkspaceRoleRequest,
  type SaveSpeakerBindingDraftRequest,
  type SaveSpeakerBindingDraftResponse,
  type SourceBindingSummaryListResponse,
  type SourceSpeakerListResponse,
  type UpdateWorkspaceRoleRequest,
  type WorkspaceRoleListResponse,
  type WorkspaceRoleResponse
} from "@persona-memory/contracts";
import { RoleRepository, RoleRepositoryError, type SourceRawArtifactReference } from "@persona-memory/db";
import type { ArtifactStore } from "@persona-memory/object-store";
import { ApiError } from "./errors";
import type { WorkspaceService } from "./workspace-service";

export interface RoleBindingServiceDependencies {
  roleRepository: RoleRepository;
  artifactStore: ArtifactStore;
  workspaceService: WorkspaceService;
}

export interface DeleteSourceResponse {
  sourceDocumentId: string;
  deletedAt: string;
}

export class RoleBindingService {
  private readonly roleRepository: RoleRepository;
  private readonly artifactStore: ArtifactStore;
  private readonly workspaceService: WorkspaceService;

  // Creates the role binding service with repository and artifact dependencies.
  constructor(dependencies: RoleBindingServiceDependencies) {
    this.roleRepository = dependencies.roleRepository;
    this.artifactStore = dependencies.artifactStore;
    this.workspaceService = dependencies.workspaceService;
  }

  // Creates a workspace role from explicit user-confirmed role policy.
  async createWorkspaceRole(workspaceId: string, request: CreateWorkspaceRoleRequest): Promise<WorkspaceRoleResponse> {
    try {
      const roleInput: Parameters<RoleRepository["createWorkspaceRole"]>[0] = {
        workspaceId,
        displayName: request.displayName,
        note: request.note ?? "",
        profileClass: request.profileClass
      };
      if (request.identityKind !== undefined) {
        roleInput.identityKind = request.identityKind;
      }
      const role = await this.roleRepository.createWorkspaceRole(roleInput);
      await this.workspaceService.touchActivity(workspaceId);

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

  // Updates user-owned role display fields.
  async updateWorkspaceRole(
    workspaceId: string,
    roleId: string,
    request: UpdateWorkspaceRoleRequest
  ): Promise<WorkspaceRoleResponse> {
    if (request.displayName === undefined && request.note === undefined) {
      throw new ApiError(400, "ROLE_UPDATE_EMPTY", "Role update must include displayName or note.");
    }

    try {
      const role = await this.roleRepository.updateWorkspaceRole(buildUpdateWorkspaceRoleInput(workspaceId, roleId, request));
      await this.workspaceService.touchActivity(workspaceId);

      return workspaceRoleResponseSchema.parse({ role });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Lists source-local speakers, existing bindings, and saved binding drafts for a source document.
  async listSourceSpeakers(workspaceId: string, sourceDocumentId: string): Promise<SourceSpeakerListResponse> {
    try {
      const [sourceSpeakers, bindings, bindingDrafts] = await Promise.all([
        this.roleRepository.listSourceSpeakers(workspaceId, sourceDocumentId),
        this.roleRepository.listSourceSpeakerBindings(workspaceId, sourceDocumentId),
        this.roleRepository.listSourceSpeakerBindingDrafts(workspaceId, sourceDocumentId)
      ]);

      return sourceSpeakerListResponseSchema.parse({ sourceSpeakers, bindings, bindingDrafts });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Saves one speaker's binding draft without creating roles or effective bindings.
  async saveSpeakerBindingDraft(
    workspaceId: string,
    sourceDocumentId: string,
    sourceSpeakerId: string,
    request: SaveSpeakerBindingDraftRequest
  ): Promise<SaveSpeakerBindingDraftResponse> {
    try {
      const bindingDraft = await this.roleRepository.saveSpeakerBindingDraft({
        workspaceId,
        sourceDocumentId,
        sourceSpeakerId,
        request
      });
      await this.workspaceService.touchActivity(workspaceId);

      return saveSpeakerBindingDraftResponseSchema.parse({ bindingDraft });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Commits every saved speaker binding draft for one source.
  async confirmSpeakerBinding(workspaceId: string, sourceDocumentId: string): Promise<ConfirmSpeakerBindingResponse> {
    try {
      const result = await this.roleRepository.commitSourceSpeakerBindings({ workspaceId, sourceDocumentId });
      await this.discardRawArtifactIfNeeded(result.rawArtifactToDiscard);
      await this.workspaceService.touchActivity(workspaceId);

      return confirmSpeakerBindingResponseSchema.parse({
        bindings: result.bindings,
        workspaceRoles: result.workspaceRoles
      });
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Deletes a pending unbound source after deleting its raw artifact.
  async deletePendingSource(workspaceId: string, sourceDocumentId: string): Promise<DeleteSourceResponse> {
    try {
      const deletionTarget = await this.roleRepository.getPendingSourceDeletionTarget(workspaceId, sourceDocumentId);
      await this.deleteRawArtifactIfPresent(deletionTarget.rawArtifact);
      await this.roleRepository.deletePendingSource(workspaceId, sourceDocumentId);
      await this.workspaceService.touchActivity(workspaceId);

      return { sourceDocumentId, deletedAt: new Date().toISOString() };
    } catch (error) {
      throw mapRoleBindingServiceError(error);
    }
  }

  // Deletes and clears a raw artifact reference produced by source import.
  private async discardRawArtifactIfNeeded(rawArtifact: SourceRawArtifactReference | undefined): Promise<void> {
    if (rawArtifact === undefined) {
      return;
    }

    await this.deleteRawArtifactIfPresent(rawArtifact);
    await this.roleRepository.clearSourceRawArtifactReference(rawArtifact.workspaceId, rawArtifact.sourceDocumentId);
  }

  // Deletes a raw artifact when the DB still has a storage reference.
  private async deleteRawArtifactIfPresent(rawArtifact: SourceRawArtifactReference | undefined): Promise<void> {
    if (rawArtifact === undefined) {
      return;
    }
    if (rawArtifact.storageKey === undefined) {
      if (rawArtifact.storageUri === undefined) {
        return;
      }
      throw new ApiError(500, "SOURCE_RAW_DISCARD_FAILED", `Source '${rawArtifact.sourceDocumentId}' has no deletable storage key.`);
    }

    try {
      await this.artifactStore.delete(rawArtifact.storageKey);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Raw source artifact deletion failed.";
      throw new ApiError(500, "SOURCE_RAW_DISCARD_FAILED", message);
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
  if (request.note !== undefined) {
    input.note = request.note;
  }

  return input;
}

// Maps role repository failures into typed API errors.
function mapRoleBindingServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof RoleRepositoryError) {
    if (
      error.code === "BINDING_DECISION_INVALID" ||
      error.code === "BINDING_EXISTING_ROLE_REQUIRED" ||
      error.code === "BINDING_ROLE_CLASS_MISMATCH" ||
      error.code === "BINDING_DISPLAY_NAME_REQUIRED" ||
      error.code === "DRAFT_DISPLAY_NAME_TAKEN" ||
      error.code === "DRAFT_ORIGIN_INVALID" ||
      error.code === "INVALID_BINDING_REQUEST" ||
      error.code === "ROLE_PROFILE_CLASS_NOT_ALLOWED"
    ) {
      return new ApiError(400, error.code, error.message);
    }
    if (
      error.code === "SOURCE_ALREADY_PROCESSED" ||
      error.code === "SOURCE_DELETE_NOT_ALLOWED" ||
      error.code === "USER_SELF_ROLE_ALREADY_EXISTS"
    ) {
      return new ApiError(409, error.code, error.message);
    }

    return new ApiError(404, error.code, error.message);
  }

  throw error;
}
