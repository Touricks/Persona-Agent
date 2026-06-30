// Repository for workspace catalog persistence and activity metadata.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  bulkDeleteWorkspacesResponseSchema,
  deleteWorkspaceResponseSchema,
  type BulkDeleteWorkspacesResponse,
  workspaceSchema,
  workspaceSummarySchema,
  type DeleteWorkspaceResponse,
  type Workspace,
  type WorkspaceSummary
} from "@persona-memory/contracts";

export type WorkspaceRepositoryErrorCode = "WORKSPACE_NOT_FOUND";

export interface CreateWorkspaceRepositoryInput {
  displayName: string;
  workspaceId?: string;
}

export interface UpdateWorkspaceRepositoryInput {
  displayName?: string;
}

interface WorkspaceRow {
  id: string;
  displayName: string;
  createdAt: Date;
  updatedAt: Date;
  lastActivityAt: Date;
}

interface WorkspaceSummaryRow extends WorkspaceRow {
  sourceDocumentCount: number;
  workspaceRoleCount: number;
  profileBuildRunCount: number;
  chatSessionCount: number;
}

export class WorkspaceRepositoryError extends Error {
  readonly code: WorkspaceRepositoryErrorCode;
  readonly missingWorkspaceIds?: readonly string[];

  // Creates a typed repository error for API mapping.
  constructor(code: WorkspaceRepositoryErrorCode, message: string, missingWorkspaceIds?: readonly string[]) {
    super(message);
    this.name = "WorkspaceRepositoryError";
    this.code = code;
    if (missingWorkspaceIds !== undefined) {
      this.missingWorkspaceIds = missingWorkspaceIds;
    }
  }
}

export class WorkspaceRepository {
  private readonly pool: Pool;

  // Creates a repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Creates a durable workspace catalog row.
  async createWorkspace(input: CreateWorkspaceRepositoryInput): Promise<Workspace> {
    const id = input.workspaceId ?? prefixedId("workspace");
    const result = await this.pool.query<WorkspaceRow>(
      `INSERT INTO workspaces (id, display_name)
       VALUES ($1, $2)
       RETURNING
         id,
         display_name AS "displayName",
         created_at AS "createdAt",
         updated_at AS "updatedAt",
         last_activity_at AS "lastActivityAt"`,
      [id, input.displayName]
    );

    return mapWorkspaceRow(requiredFirstRow(result.rows, "workspace insert"));
  }

  // Lists workspaces ordered by recent product activity.
  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    const result = await this.pool.query<WorkspaceSummaryRow>(
      `SELECT
         w.id,
         w.display_name AS "displayName",
         w.created_at AS "createdAt",
         w.updated_at AS "updatedAt",
         w.last_activity_at AS "lastActivityAt",
         (SELECT count(*)::int FROM source_documents sd WHERE sd.workspace_id = w.id) AS "sourceDocumentCount",
         (SELECT count(*)::int FROM workspace_roles wr WHERE wr.workspace_id = w.id) AS "workspaceRoleCount",
         (SELECT count(*)::int FROM profile_build_runs pbr WHERE pbr.workspace_id = w.id) AS "profileBuildRunCount",
         (SELECT count(*)::int FROM persona_chat_sessions pcs WHERE pcs.workspace_id = w.id) AS "chatSessionCount"
       FROM workspaces w
       ORDER BY w.last_activity_at DESC, w.created_at DESC, w.id ASC`
    );

    return result.rows.map(mapWorkspaceSummaryRow);
  }

  // Reads a workspace by id when present.
  async getWorkspace(workspaceId: string): Promise<Workspace | undefined> {
    const result = await this.pool.query<WorkspaceRow>(
      `SELECT
         id,
         display_name AS "displayName",
         created_at AS "createdAt",
         updated_at AS "updatedAt",
         last_activity_at AS "lastActivityAt"
       FROM workspaces
       WHERE id = $1`,
      [workspaceId]
    );
    const row = result.rows[0];

    return row === undefined ? undefined : mapWorkspaceRow(row);
  }

  // Reads a workspace or throws the stable not-found repository error.
  async requireWorkspace(workspaceId: string): Promise<Workspace> {
    const workspace = await this.getWorkspace(workspaceId);
    if (workspace === undefined) {
      throw new WorkspaceRepositoryError("WORKSPACE_NOT_FOUND", "Workspace not found.");
    }

    return workspace;
  }

  // Updates workspace catalog fields owned by the user.
  async updateWorkspace(workspaceId: string, input: UpdateWorkspaceRepositoryInput): Promise<Workspace> {
    if (input.displayName === undefined) {
      return this.requireWorkspace(workspaceId);
    }

    const result = await this.pool.query<WorkspaceRow>(
      `UPDATE workspaces
          SET display_name = $2,
              updated_at = clock_timestamp()
        WHERE id = $1
        RETURNING
          id,
          display_name AS "displayName",
          created_at AS "createdAt",
          updated_at AS "updatedAt",
          last_activity_at AS "lastActivityAt"`,
      [workspaceId, input.displayName]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new WorkspaceRepositoryError("WORKSPACE_NOT_FOUND", "Workspace not found.");
    }

    return mapWorkspaceRow(row);
  }

  // Updates the activity timestamp after workspace-scoped product work succeeds.
  async touchWorkspaceActivity(workspaceId: string): Promise<Workspace> {
    const result = await this.pool.query<WorkspaceRow>(
      `UPDATE workspaces
          SET last_activity_at = clock_timestamp()
        WHERE id = $1
        RETURNING
          id,
          display_name AS "displayName",
          created_at AS "createdAt",
          updated_at AS "updatedAt",
          last_activity_at AS "lastActivityAt"`,
      [workspaceId]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new WorkspaceRepositoryError("WORKSPACE_NOT_FOUND", "Workspace not found.");
    }

    return mapWorkspaceRow(row);
  }

  // Deletes one workspace and its workspace-scoped rows through FK cascade.
  async deleteWorkspaceCascade(workspaceId: string): Promise<DeleteWorkspaceResponse> {
    const response = await this.deleteWorkspaceRowsCascade([workspaceId], false);

    return deleteWorkspaceResponseSchema.parse({
      workspaceId: response.deletedWorkspaceIds[0] ?? workspaceId,
      deletedAt: response.deletedAt
    });
  }

  // Deletes multiple workspaces and their workspace-scoped rows through FK cascade.
  async deleteWorkspacesCascade(workspaceIds: readonly string[]): Promise<BulkDeleteWorkspacesResponse> {
    return this.deleteWorkspaceRowsCascade(workspaceIds, true);
  }

  // Runs the workspace delete transaction after locking every requested workspace.
  private async deleteWorkspaceRowsCascade(
    workspaceIds: readonly string[],
    includeMissingWorkspaceIds: boolean
  ): Promise<BulkDeleteWorkspacesResponse> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await lockWorkspacesForDelete(client, workspaceIds, includeMissingWorkspaceIds);
      await client.query("DELETE FROM workspaces WHERE id = ANY($1::text[])", [workspaceIds]);
      await client.query("COMMIT");

      return bulkDeleteWorkspacesResponseSchema.parse({
        deletedWorkspaceIds: workspaceIds,
        deletedAt: new Date().toISOString()
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

// Locks workspace rows before relying on FK cascade for deletion.
async function lockWorkspacesForDelete(client: PoolClient, workspaceIds: readonly string[], includeMissingWorkspaceIds: boolean): Promise<void> {
  const result = await client.query<{ id: string }>("SELECT id FROM workspaces WHERE id = ANY($1::text[]) FOR UPDATE", [workspaceIds]);
  const foundWorkspaceIds = new Set(result.rows.map((row) => row.id));
  const missingWorkspaceIds = workspaceIds.filter((workspaceId) => !foundWorkspaceIds.has(workspaceId));
  if (missingWorkspaceIds.length > 0) {
    throw new WorkspaceRepositoryError(
      "WORKSPACE_NOT_FOUND",
      "Workspace not found.",
      includeMissingWorkspaceIds ? missingWorkspaceIds : undefined
    );
  }
}

// Generates repository-owned ids with stable semantic prefixes.
function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// Returns the first row or fails loudly for impossible empty RETURNING results.
function requiredFirstRow<Row>(rows: Row[], context: string): Row {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(`Expected ${context} to return a row.`);
  }

  return row;
}

// Maps a PostgreSQL workspace row into the public workspace DTO.
function mapWorkspaceRow(row: WorkspaceRow): Workspace {
  return workspaceSchema.parse({
    id: row.id,
    displayName: row.displayName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString()
  });
}

// Maps a PostgreSQL workspace row plus cheap counts into a summary DTO.
function mapWorkspaceSummaryRow(row: WorkspaceSummaryRow): WorkspaceSummary {
  return workspaceSummarySchema.parse({
    id: row.id,
    displayName: row.displayName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
    counts: {
      sourceDocumentCount: row.sourceDocumentCount,
      workspaceRoleCount: row.workspaceRoleCount,
      profileBuildRunCount: row.profileBuildRunCount,
      chatSessionCount: row.chatSessionCount
    }
  });
}
