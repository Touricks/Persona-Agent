// Profile Preview API service for active PersonaDocument dashboard reads.
import {
  profilePreviewResponseSchema,
  restorePersonaHeadResultSchema,
  type ProfilePreviewResponse,
  type RestorePersonaHeadRequest,
  type RestorePersonaHeadResult
} from "@persona-memory/contracts";
import { ProfileBuildRepository, ProfileBuildRepositoryError, ProfilePreviewRepository, ProfilePreviewRepositoryError } from "@persona-memory/db";
import { ApiError } from "./errors";

export interface ProfilePreviewServiceDependencies {
  profileBuildRepository: ProfileBuildRepository;
  profilePreviewRepository: ProfilePreviewRepository;
}

export interface GetProfilePreviewRequest {
  workspaceId: string;
  targetRoleId?: string;
  commitId?: string;
}

export class ProfilePreviewService {
  private readonly profileBuildRepository: ProfileBuildRepository;
  private readonly profilePreviewRepository: ProfilePreviewRepository;

  // Creates the Profile Preview service with repository dependencies.
  constructor(dependencies: ProfilePreviewServiceDependencies) {
    this.profileBuildRepository = dependencies.profileBuildRepository;
    this.profilePreviewRepository = dependencies.profilePreviewRepository;
  }

  // Reads the active or requested PersonaDocument preview state for a workspace.
  async getProfilePreview(request: GetProfilePreviewRequest): Promise<ProfilePreviewResponse> {
    try {
      return profilePreviewResponseSchema.parse(await this.profilePreviewRepository.getProfilePreview(request));
    } catch (error) {
      throw mapProfilePreviewServiceError(error);
    }
  }

  // Restores the active Persona head to an existing version without creating a commit.
  async restorePersonaHead(workspaceId: string, request: RestorePersonaHeadRequest): Promise<RestorePersonaHeadResult> {
    if (request.workspaceId !== workspaceId) {
      throw new ApiError(400, "WORKSPACE_MISMATCH", "Restore request workspace does not match the route workspace.");
    }

    try {
      return restorePersonaHeadResultSchema.parse(await this.profileBuildRepository.restorePersonaHead(request));
    } catch (error) {
      throw mapProfilePreviewServiceError(error);
    }
  }
}

// Maps Profile Preview repository failures into typed API errors.
function mapProfilePreviewServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof ProfilePreviewRepositoryError) {
    if (error.code === "WORKSPACE_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  if (error instanceof ProfileBuildRepositoryError) {
    if (error.code === "WORKSPACE_NOT_FOUND" || error.code === "PERSONA_COMMIT_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
