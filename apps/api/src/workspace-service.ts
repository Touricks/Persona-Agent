// Workspace API service for catalog CRUD and activity ownership.
import {
  bulkDeleteWorkspacesRequestSchema,
  bulkDeleteWorkspacesResponseSchema,
  createWorkspaceResponseSchema,
  deleteWorkspaceResponseSchema,
  type BulkDeleteWorkspacesResponse,
  listWorkspacesResponseSchema,
  workspaceDisplayNameMaxLength,
  workspaceResponseSchema,
  workspaceHomeSummaryResponseSchema,
  type CreateWorkspaceRequest,
  type CreateWorkspaceResponse,
  type DeleteWorkspaceResponse,
  type ListWorkspacesResponse,
  type UpdateWorkspaceRequest,
  type Workspace,
  type WorkspaceHomeSummaryResponse,
  type WorkspaceResponse
} from "@persona-memory/contracts";
import { WorkspaceRepository, WorkspaceRepositoryError } from "@persona-memory/db";
import { ApiError } from "./errors";

export interface WorkspaceServiceDependencies {
  workspaceRepository: WorkspaceRepository;
}

export class WorkspaceService {
  private readonly workspaceRepository: WorkspaceRepository;

  // Creates the workspace service with repository dependencies.
  constructor(dependencies: WorkspaceServiceDependencies) {
    this.workspaceRepository = dependencies.workspaceRepository;
  }

  // Creates a workspace owned by the authenticated user.
  async createWorkspace(request: CreateWorkspaceRequest, ownerId: string): Promise<CreateWorkspaceResponse> {
    const workspace = await this.workspaceRepository.createWorkspace({
      displayName: normalizeWorkspaceDisplayName(request.displayName),
      ownerId
    });

    return createWorkspaceResponseSchema.parse({ workspace });
  }

  // Lists durable workspaces owned by the authenticated user, ordered by recent activity.
  async listWorkspaces(ownerId: string): Promise<ListWorkspacesResponse> {
    const workspaces = await this.workspaceRepository.listWorkspaces(ownerId);

    return listWorkspacesResponseSchema.parse({ workspaces });
  }

  // Reads the owning user id for the workspace ownership guard, or undefined when the workspace does not exist.
  async getWorkspaceOwnerId(workspaceId: string): Promise<string | undefined> {
    return this.workspaceRepository.getWorkspaceOwnerId(workspaceId);
  }

  // Asserts every workspace id is owned by the user, reporting missing or foreign ids the same way as a bulk not-found error.
  async assertAllOwnedBy(workspaceIds: readonly string[], userId: string): Promise<void> {
    const unauthorizedWorkspaceIds: string[] = [];
    for (const workspaceId of workspaceIds) {
      const ownerId = await this.workspaceRepository.getWorkspaceOwnerId(workspaceId);
      if (ownerId === undefined || ownerId !== userId) {
        unauthorizedWorkspaceIds.push(workspaceId);
      }
    }

    if (unauthorizedWorkspaceIds.length > 0) {
      throw mapWorkspaceServiceError(new WorkspaceRepositoryError("WORKSPACE_NOT_FOUND", "Workspace not found.", unauthorizedWorkspaceIds));
    }
  }

  // Reads one workspace by id, including the newest active profile summary for shell surfaces.
  async getWorkspace(workspaceId: string): Promise<WorkspaceResponse> {
    const workspace = await this.requireWorkspace(workspaceId);
    const activeProfile = await this.workspaceRepository.getWorkspaceActiveProfileSummary(workspaceId);

    return workspaceResponseSchema.parse({
      workspace,
      ...(activeProfile === undefined ? {} : { activeProfile })
    });
  }

  // Reads the workspace home summary from repository-owned product tables.
  async getWorkspaceHomeSummary(workspaceId: string): Promise<WorkspaceHomeSummaryResponse> {
    try {
      const summary = await this.workspaceRepository.getWorkspaceHomeSummary(workspaceId);

      return workspaceHomeSummaryResponseSchema.parse({ summary });
    } catch (error) {
      throw mapWorkspaceServiceError(error);
    }
  }

  // Updates user-owned workspace metadata.
  async updateWorkspace(workspaceId: string, request: UpdateWorkspaceRequest): Promise<WorkspaceResponse> {
    try {
      const workspace = await this.workspaceRepository.updateWorkspace(
        workspaceId,
        request.displayName === undefined
          ? {}
          : { displayName: normalizeWorkspaceDisplayName(request.displayName) }
      );

      return workspaceResponseSchema.parse({ workspace });
    } catch (error) {
      throw mapWorkspaceServiceError(error);
    }
  }

  // Deletes one workspace and its workspace-scoped product rows.
  async deleteWorkspace(workspaceId: string): Promise<DeleteWorkspaceResponse> {
    try {
      return deleteWorkspaceResponseSchema.parse(await this.workspaceRepository.deleteWorkspaceCascade(workspaceId));
    } catch (error) {
      throw mapWorkspaceServiceError(error);
    }
  }

  // Deletes multiple workspaces in one all-or-nothing repository transaction.
  async deleteWorkspaces(workspaceIds: readonly string[]): Promise<BulkDeleteWorkspacesResponse> {
    const request = bulkDeleteWorkspacesRequestSchema.parse({ workspaceIds });
    try {
      return bulkDeleteWorkspacesResponseSchema.parse(await this.workspaceRepository.deleteWorkspacesCascade(request.workspaceIds));
    } catch (error) {
      throw mapWorkspaceServiceError(error);
    }
  }

  // Requires a workspace for workspace-scoped operations.
  async requireWorkspace(workspaceId: string): Promise<Workspace> {
    try {
      return await this.workspaceRepository.requireWorkspace(workspaceId);
    } catch (error) {
      throw mapWorkspaceServiceError(error);
    }
  }

  // Touches the workspace activity timestamp after successful product work.
  async touchActivity(workspaceId: string): Promise<Workspace> {
    try {
      return await this.workspaceRepository.touchWorkspaceActivity(workspaceId);
    } catch (error) {
      throw mapWorkspaceServiceError(error);
    }
  }
}

// Trims and validates the user-owned workspace display name.
function normalizeWorkspaceDisplayName(displayName: string): string {
  const normalized = displayName.trim();
  if (normalized.length === 0 || normalized.length > workspaceDisplayNameMaxLength) {
    throw new ApiError(
      400,
      "WORKSPACE_DISPLAY_NAME_INVALID",
      `Workspace display name must be 1-${workspaceDisplayNameMaxLength} characters.`
    );
  }

  return normalized;
}

// Maps repository failures into stable public API errors.
function mapWorkspaceServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof WorkspaceRepositoryError && error.code === "WORKSPACE_NOT_FOUND") {
    if (error.missingWorkspaceIds !== undefined && error.missingWorkspaceIds.length > 0) {
      return new ApiError(404, "WORKSPACE_NOT_FOUND", `Workspace not found: ${error.missingWorkspaceIds.join(", ")}`, [
        {
          path: "workspaceIds",
          message: `Missing workspace ids: ${error.missingWorkspaceIds.join(", ")}`
        }
      ]);
    }

    return new ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  }

  throw error;
}
