import type {
  BrandedId,
  CreateWorkspaceRequest,
  PersonalityDimensionSet,
  WorkflowStatus
} from "@persona-agent/contracts";
import { createId } from "@persona-agent/contracts";

import { RepositoryError } from "./errors.js";

export interface WorkspaceRecord {
  id: BrandedId<"ws">;
  displayName: string;
  primaryLanguage: string;
  selfOrientation: string | undefined;
  targetOrientation: string | undefined;
  orientationNotes: string | undefined;
  orientationAssumptionLabel: string;
  personalityDimensionSet: PersonalityDimensionSet;
  workflowStatus: WorkflowStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkspaceRepository {
  create(input: CreateWorkspaceRequest): Promise<WorkspaceRecord>;
  get(workspaceId: BrandedId<"ws">): Promise<WorkspaceRecord>;
  updateStatus(workspaceId: BrandedId<"ws">, workflowStatus: WorkflowStatus): Promise<WorkspaceRecord>;
}

export class InMemoryWorkspaceRepository implements WorkspaceRepository {
  private readonly workspaces = new Map<BrandedId<"ws">, WorkspaceRecord>();

  async create(input: CreateWorkspaceRequest): Promise<WorkspaceRecord> {
    const now = new Date();
    const workspace: WorkspaceRecord = {
      id: createId("ws"),
      displayName: input.displayName,
      primaryLanguage: input.primaryLanguage,
      selfOrientation: input.selfOrientation,
      targetOrientation: input.targetOrientation,
      orientationNotes: input.orientationNotes,
      orientationAssumptionLabel: "user_provided_assumption",
      personalityDimensionSet: input.personalityDimensionSet ?? "combined_mbti_ocean",
      workflowStatus: "workspace_draft",
      createdAt: now,
      updatedAt: now
    };
    this.workspaces.set(workspace.id, workspace);
    return workspace;
  }

  async get(workspaceId: BrandedId<"ws">): Promise<WorkspaceRecord> {
    const workspace = this.workspaces.get(workspaceId);
    if (!workspace) {
      throw new RepositoryError("not_found", `Workspace not found: ${workspaceId}`);
    }
    return workspace;
  }

  async updateStatus(workspaceId: BrandedId<"ws">, workflowStatus: WorkflowStatus): Promise<WorkspaceRecord> {
    const workspace = await this.get(workspaceId);
    const updated = { ...workspace, workflowStatus, updatedAt: new Date() };
    this.workspaces.set(workspaceId, updated);
    return updated;
  }
}
