// Profile Preview API service for active PersonaDocument dashboard reads.
import {
  profilePreviewResponseSchema,
  type ProfilePreviewResponse
} from "@persona-memory/contracts";
import { ProfilePreviewRepository, ProfilePreviewRepositoryError } from "@persona-memory/db";
import { ApiError } from "./errors";

export interface ProfilePreviewServiceDependencies {
  profilePreviewRepository: ProfilePreviewRepository;
}

export interface GetProfilePreviewRequest {
  workspaceId: string;
  targetRoleId?: string;
  commitId?: string;
}

export class ProfilePreviewService {
  private readonly profilePreviewRepository: ProfilePreviewRepository;

  // Creates the Profile Preview service with repository dependencies.
  constructor(dependencies: ProfilePreviewServiceDependencies) {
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

  throw error;
}
