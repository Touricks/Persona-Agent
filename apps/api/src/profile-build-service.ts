// Profile Build API service for queued build run creation and durable queue intent.
import {
  startProfileBuildResponseSchema,
  type StartProfileBuildRequest,
  type StartProfileBuildResponse
} from "@persona-memory/contracts";
import { ProfileBuildRepository, ProfileBuildRepositoryError } from "@persona-memory/db";
import { ApiError } from "./errors";

export interface ProfileBuildServiceDependencies {
  profileBuildRepository: ProfileBuildRepository;
}

export class ProfileBuildService {
  private readonly profileBuildRepository: ProfileBuildRepository;

  // Creates the profile build service with repository dependencies.
  constructor(dependencies: ProfileBuildServiceDependencies) {
    this.profileBuildRepository = dependencies.profileBuildRepository;
  }

  // Starts a queued profile build run for a workspace.
  async startProfileBuild(workspaceId: string, request: StartProfileBuildRequest): Promise<StartProfileBuildResponse> {
    try {
      const input = {
        workspaceId,
        sourceDocumentIds: request.sourceDocumentIds,
        targetRoleIds: request.targetRoleIds,
        contextRoleIds: request.contextRoleIds ?? [],
        otherRoleIds: request.otherRoleIds ?? [],
        policyVersion: request.policyVersion,
        promptVersion: request.promptVersion
      };
      const result = await this.profileBuildRepository.startProfileBuild(
        request.modelRef === undefined ? input : { ...input, modelRef: request.modelRef }
      );

      return startProfileBuildResponseSchema.parse(result);
    } catch (error) {
      throw mapProfileBuildServiceError(error);
    }
  }
}

// Maps profile build repository failures into typed API errors.
function mapProfileBuildServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof ProfileBuildRepositoryError) {
    if (error.code === "WORKSPACE_NOT_FOUND" || error.code === "PROFILE_BUILD_RUN_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
