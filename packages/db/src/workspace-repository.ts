// Repository for workspace catalog persistence and activity metadata.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  bulkDeleteWorkspacesResponseSchema,
  deleteWorkspaceResponseSchema,
  type BulkDeleteWorkspacesResponse,
  workspaceSchema,
  workspaceHomeSummarySchema,
  type WorkspaceHomeActivity,
  type WorkspaceHomeActivityKey,
  type WorkspaceHomeModule,
  type WorkspaceHomeModuleKey,
  type WorkspaceHomeModuleStatus,
  type WorkspaceHomeNextAction,
  type WorkspaceHomeSummary,
  workspaceSummarySchema,
  type DeleteWorkspaceResponse,
  type Workspace,
  type WorkspaceActiveProfileSummary,
  type WorkspaceSummary
} from "@persona-memory/contracts";

export type WorkspaceRepositoryErrorCode = "WORKSPACE_NOT_FOUND";

export interface CreateWorkspaceRepositoryInput {
  displayName: string;
  ownerId: string;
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
  activeProfile: WorkspaceActiveProfileSummary | null;
  sourceDocumentCount: number;
  workspaceRoleCount: number;
  targetRoleCount: number;
  profileBuildRunCount: number;
  chatSessionCount: number;
}

interface WorkspaceHomeSummaryRow extends WorkspaceRow {
  sourceDocumentCount: number;
  pendingSourceDocumentCount: number;
  targetRoleCount: number;
  contextRoleCount: number;
  profileBuildRunCount: number;
  activePersonaHeadCount: number;
  chatSessionCount: number;
  providerTraceCount: number;
  chatTraceCount: number;
  traceIssueCount: number;
  latestSourceAt: Date | null;
  latestRoleUpdatedAt: Date | null;
  latestProfileBuildStatus: string | null;
  latestProfileBuildAt: Date | null;
  latestPersonaHeadUpdatedAt: Date | null;
  latestChatUpdatedAt: Date | null;
  latestTraceAt: Date | null;
  transferImportedRoleCount: number;
  latestTransferImportAt: Date | null;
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

  // Creates a durable workspace catalog row owned by the authenticated user.
  async createWorkspace(input: CreateWorkspaceRepositoryInput): Promise<Workspace> {
    const id = input.workspaceId ?? prefixedId("workspace");
    const result = await this.pool.query<WorkspaceRow>(
      `INSERT INTO workspaces (id, display_name, owner_id)
       VALUES ($1, $2, $3)
       RETURNING
         id,
         display_name AS "displayName",
         created_at AS "createdAt",
         updated_at AS "updatedAt",
         last_activity_at AS "lastActivityAt"`,
      [id, input.displayName, input.ownerId]
    );

    return mapWorkspaceRow(requiredFirstRow(result.rows, "workspace insert"));
  }

  // Reads the owning user id for the workspace ownership guard, or undefined when the workspace or owner does not exist.
  async getWorkspaceOwnerId(workspaceId: string): Promise<string | undefined> {
    const result = await this.pool.query<{ ownerId: string | null }>(`SELECT owner_id AS "ownerId" FROM workspaces WHERE id = $1`, [
      workspaceId
    ]);
    const row = result.rows[0];

    return row?.ownerId ?? undefined;
  }

  // Lists workspaces owned by the authenticated user, ordered by recent product activity.
  async listWorkspaces(ownerId: string): Promise<WorkspaceSummary[]> {
    const result = await this.pool.query<WorkspaceSummaryRow>(
      `SELECT
         w.id,
         w.display_name AS "displayName",
         w.created_at AS "createdAt",
         w.updated_at AS "updatedAt",
         w.last_activity_at AS "lastActivityAt",
         (SELECT count(*)::int FROM source_documents sd WHERE sd.workspace_id = w.id) AS "sourceDocumentCount",
         (SELECT count(*)::int FROM workspace_roles wr WHERE wr.workspace_id = w.id) AS "workspaceRoleCount",
         (SELECT count(*)::int FROM workspace_roles wr WHERE wr.workspace_id = w.id AND wr.profile_class = 'target') AS "targetRoleCount",
         (SELECT count(*)::int FROM profile_build_runs pbr WHERE pbr.workspace_id = w.id) AS "profileBuildRunCount",
         (SELECT count(*)::int FROM persona_chat_sessions pcs WHERE pcs.workspace_id = w.id) AS "chatSessionCount",
         (
           SELECT jsonb_build_object(
             'commitNumber', active_profile.commit_number,
             'targetRoleDisplayName', active_profile.target_role_display_name,
             'activeHeadCount', active_profile.active_head_count
           )
             FROM (
               SELECT
                 pvc.commit_number,
                 wr.display_name AS target_role_display_name,
                 (count(*) OVER ())::int AS active_head_count
               FROM persona_heads ph
               JOIN persona_version_commits pvc
                 ON pvc.id = ph.active_commit_id
                AND pvc.workspace_id = ph.workspace_id
                AND pvc.target_role_id = ph.target_role_id
               JOIN workspace_roles wr
                 ON wr.id = ph.target_role_id
                AND wr.workspace_id = ph.workspace_id
              WHERE ph.workspace_id = w.id
                AND ph.active_commit_id IS NOT NULL
              ORDER BY ph.updated_at DESC, pvc.created_at DESC, pvc.commit_number DESC, pvc.id ASC
              LIMIT 1
             ) active_profile
         ) AS "activeProfile"
       FROM workspaces w
       WHERE w.owner_id = $1
       ORDER BY w.last_activity_at DESC, w.created_at DESC, w.id ASC`,
      [ownerId]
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

  // Reads the newest active persona head summary for the workspace detail read model.
  async getWorkspaceActiveProfileSummary(workspaceId: string): Promise<WorkspaceActiveProfileSummary | undefined> {
    const result = await this.pool.query<WorkspaceActiveProfileSummary>(
      `SELECT
         pvc.commit_number AS "commitNumber",
         wr.display_name AS "targetRoleDisplayName",
         (count(*) OVER ())::int AS "activeHeadCount"
       FROM persona_heads ph
       JOIN persona_version_commits pvc
         ON pvc.id = ph.active_commit_id
        AND pvc.workspace_id = ph.workspace_id
        AND pvc.target_role_id = ph.target_role_id
       JOIN workspace_roles wr
         ON wr.id = ph.target_role_id
        AND wr.workspace_id = ph.workspace_id
      WHERE ph.workspace_id = $1
        AND ph.active_commit_id IS NOT NULL
      ORDER BY ph.updated_at DESC, pvc.created_at DESC, pvc.commit_number DESC, pvc.id ASC
      LIMIT 1`,
      [workspaceId]
    );
    const row = result.rows[0];

    return row === undefined
      ? undefined
      : {
          commitNumber: row.commitNumber,
          targetRoleDisplayName: row.targetRoleDisplayName,
          activeHeadCount: row.activeHeadCount
        };
  }

  // Reads the workspace home summary from durable workspace-scoped product tables.
  async getWorkspaceHomeSummary(workspaceId: string): Promise<WorkspaceHomeSummary> {
    const result = await this.pool.query<WorkspaceHomeSummaryRow>(
      `SELECT
         w.id,
         w.display_name AS "displayName",
         w.created_at AS "createdAt",
         w.updated_at AS "updatedAt",
         w.last_activity_at AS "lastActivityAt",
         (SELECT count(*)::int FROM source_documents sd WHERE sd.workspace_id = w.id) AS "sourceDocumentCount",
         (
           SELECT count(*)::int
             FROM source_documents sd
            WHERE sd.workspace_id = w.id
              AND NOT EXISTS (
                SELECT 1
                  FROM speaker_role_bindings srb
                 WHERE srb.source_document_id = sd.id
                   AND srb.status = 'confirmed'
              )
         ) AS "pendingSourceDocumentCount",
         (SELECT count(*)::int FROM workspace_roles wr WHERE wr.workspace_id = w.id AND wr.profile_class = 'target') AS "targetRoleCount",
         (SELECT count(*)::int FROM workspace_roles wr WHERE wr.workspace_id = w.id AND wr.profile_class = 'context') AS "contextRoleCount",
         (SELECT count(*)::int FROM profile_build_runs pbr WHERE pbr.workspace_id = w.id) AS "profileBuildRunCount",
         (SELECT count(*)::int FROM persona_heads ph WHERE ph.workspace_id = w.id AND ph.active_commit_id IS NOT NULL) AS "activePersonaHeadCount",
         (SELECT count(*)::int FROM persona_chat_sessions pcs WHERE pcs.workspace_id = w.id) AS "chatSessionCount",
         (SELECT count(*)::int FROM provider_traces pt WHERE pt.workspace_id = w.id) AS "providerTraceCount",
         (SELECT count(*)::int FROM persona_chat_traces pct WHERE pct.workspace_id = w.id) AS "chatTraceCount",
         (SELECT count(*)::int FROM trace_issues ti WHERE ti.workspace_id = w.id) AS "traceIssueCount",
         (SELECT max(sd.updated_at) FROM source_documents sd WHERE sd.workspace_id = w.id) AS "latestSourceAt",
         (SELECT max(wr.updated_at) FROM workspace_roles wr WHERE wr.workspace_id = w.id) AS "latestRoleUpdatedAt",
         (
           SELECT pbr.status
             FROM profile_build_runs pbr
            WHERE pbr.workspace_id = w.id
            ORDER BY pbr.updated_at DESC, pbr.created_at DESC, pbr.id ASC
            LIMIT 1
         ) AS "latestProfileBuildStatus",
         (SELECT max(pbr.updated_at) FROM profile_build_runs pbr WHERE pbr.workspace_id = w.id) AS "latestProfileBuildAt",
         (SELECT max(ph.updated_at) FROM persona_heads ph WHERE ph.workspace_id = w.id) AS "latestPersonaHeadUpdatedAt",
         (SELECT max(pcs.updated_at) FROM persona_chat_sessions pcs WHERE pcs.workspace_id = w.id) AS "latestChatUpdatedAt",
         (
           SELECT max(trace_time)
             FROM (
               SELECT max(pt.created_at) AS trace_time FROM provider_traces pt WHERE pt.workspace_id = w.id
               UNION ALL
               SELECT max(pct.created_at) AS trace_time FROM persona_chat_traces pct WHERE pct.workspace_id = w.id
               UNION ALL
               SELECT max(ti.created_at) AS trace_time FROM trace_issues ti WHERE ti.workspace_id = w.id
             ) trace_times
         ) AS "latestTraceAt",
         (
           SELECT count(DISTINCT pvc.target_role_id)::int
             FROM persona_version_commits pvc
            WHERE pvc.workspace_id = w.id
              AND pvc.trigger = 'memory_import'
              AND pvc.commit_number = 1
         ) AS "transferImportedRoleCount",
         (
           SELECT max(pvc.created_at)
             FROM persona_version_commits pvc
            WHERE pvc.workspace_id = w.id
              AND pvc.trigger = 'memory_import'
         ) AS "latestTransferImportAt"
       FROM workspaces w
       WHERE w.id = $1`,
      [workspaceId]
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new WorkspaceRepositoryError("WORKSPACE_NOT_FOUND", "Workspace not found.");
    }

    return mapWorkspaceHomeSummaryRow(row);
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
    activeProfile: row.activeProfile ?? undefined,
    id: row.id,
    displayName: row.displayName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
    counts: {
      sourceDocumentCount: row.sourceDocumentCount,
      workspaceRoleCount: row.workspaceRoleCount,
      targetRoleCount: row.targetRoleCount,
      profileBuildRunCount: row.profileBuildRunCount,
      chatSessionCount: row.chatSessionCount
    }
  });
}

// Maps one PostgreSQL workspace row and aggregated counts into the Workspace Home DTO.
function mapWorkspaceHomeSummaryRow(row: WorkspaceHomeSummaryRow): WorkspaceHomeSummary {
  const workspace = mapWorkspaceRow(row);
  const sourceDocumentCount = row.sourceDocumentCount;
  const roleCount = row.targetRoleCount + row.contextRoleCount;
  const traceCount = row.providerTraceCount + row.chatTraceCount + row.traceIssueCount;
  const summary = workspaceHomeSummarySchema.parse({
    workspace,
    counts: {
      sourceDocumentCount,
      pendingSourceDocumentCount: row.pendingSourceDocumentCount,
      targetRoleCount: row.targetRoleCount,
      contextRoleCount: row.contextRoleCount,
      profileBuildRunCount: row.profileBuildRunCount,
      activePersonaHeadCount: row.activePersonaHeadCount,
      chatSessionCount: row.chatSessionCount,
      providerTraceCount: row.providerTraceCount,
      chatTraceCount: row.chatTraceCount,
      traceIssueCount: row.traceIssueCount
    },
    modules: [
      buildWorkspaceHomeModule("import", sourceDocumentCount > 0 ? "ready" : "waiting", sourceDocumentCount, row.pendingSourceDocumentCount, row.latestSourceAt),
      buildWorkspaceHomeModule("roles", roleCount > 0 ? "ready" : "waiting", roleCount, row.pendingSourceDocumentCount, row.latestRoleUpdatedAt),
      buildWorkspaceHomeModule(
        "profileBuild",
        row.profileBuildRunCount > 0 ? "ready" : "waiting",
        row.profileBuildRunCount,
        row.latestProfileBuildStatus === "failed" ? 1 : 0,
        row.latestProfileBuildAt
      ),
      buildWorkspaceHomeModule(
        "profilePreview",
        row.activePersonaHeadCount > 0 ? "ready" : "waiting",
        row.activePersonaHeadCount,
        0,
        row.latestPersonaHeadUpdatedAt
      ),
      buildWorkspaceHomeModule("chat", row.chatSessionCount > 0 ? "ready" : "waiting", row.chatSessionCount, 0, row.latestChatUpdatedAt),
      buildWorkspaceHomeModule("trace", traceCount > 0 ? "ready" : "waiting", traceCount, row.traceIssueCount, row.latestTraceAt),
      // Transfer (ADR-020): export is ready once any role has an active PersonaDocument head;
      // import is always available. Import primaryCount = distinct roles whose commit chain opens
      // with a memory_import commit (#1).
      buildWorkspaceHomeModule(
        "transferExport",
        row.activePersonaHeadCount > 0 ? "ready" : "waiting",
        row.activePersonaHeadCount,
        0,
        row.latestPersonaHeadUpdatedAt
      ),
      buildWorkspaceHomeModule("transferImport", "ready", row.transferImportedRoleCount, 0, row.latestTransferImportAt)
    ],
    nextActions: buildWorkspaceHomeNextActions(row),
    activity: buildWorkspaceHomeActivity(row)
  });

  return summary;
}

// Builds one module state row with optional timestamps omitted when no product row exists.
function buildWorkspaceHomeModule(
  key: WorkspaceHomeModuleKey,
  status: WorkspaceHomeModuleStatus,
  primaryCount: number,
  attentionCount: number,
  updatedAt: Date | null
): WorkspaceHomeModule {
  return {
    key,
    status,
    primaryCount,
    attentionCount,
    ...(updatedAt === null ? {} : { updatedAt: updatedAt.toISOString() })
  };
}

// Selects the highest-priority next action from persisted workspace state.
function buildWorkspaceHomeNextActions(row: WorkspaceHomeSummaryRow): WorkspaceHomeNextAction[] {
  if (row.sourceDocumentCount === 0) {
    return [
      {
        key: "import",
        label: "Import a source",
        reason: "This workspace has no persisted source document yet."
      }
    ];
  }

  if (row.pendingSourceDocumentCount > 0 || row.targetRoleCount === 0) {
    return [
      {
        key: "roles",
        label: "Bind source speakers",
        reason: "There is an imported source that still needs durable role decisions."
      }
    ];
  }

  if (row.profileBuildRunCount === 0 || row.activePersonaHeadCount === 0) {
    return [
      {
        key: "profileBuild",
        label: "Build a profile version",
        reason: "No active PersonaDocument head exists for the selected target role yet."
      }
    ];
  }

  if (row.chatSessionCount === 0) {
    return [
      {
        key: "chat",
        label: "Start a Persona Chat session",
        reason: "An active PersonaDocument is ready for profile-grounded chat."
      }
    ];
  }

  return [
    {
      key: "trace",
      label: "Review trace evidence",
      reason: "Trace Console can audit the persisted profile and chat workflow."
    }
  ];
}

// Builds a compact activity feed from latest timestamps owned by product tables.
function buildWorkspaceHomeActivity(row: WorkspaceHomeSummaryRow): WorkspaceHomeActivity[] {
  const activity: WorkspaceHomeActivity[] = [
    buildWorkspaceHomeActivityItem("workspace", "Workspace created", row.createdAt, row.displayName)
  ];
  pushWorkspaceHomeActivityItem(activity, "import", "Latest source import", row.latestSourceAt, `${row.sourceDocumentCount} source documents`);
  pushWorkspaceHomeActivityItem(
    activity,
    "roles",
    "Latest role update",
    row.latestRoleUpdatedAt,
    `${row.targetRoleCount + row.contextRoleCount} workspace roles`
  );
  pushWorkspaceHomeActivityItem(
    activity,
    "profileBuild",
    "Latest profile build",
    row.latestProfileBuildAt,
    row.latestProfileBuildStatus ?? "No profile build status"
  );
  pushWorkspaceHomeActivityItem(
    activity,
    "profilePreview",
    "Latest active profile head",
    row.latestPersonaHeadUpdatedAt,
    `${row.activePersonaHeadCount} active targets`
  );
  pushWorkspaceHomeActivityItem(activity, "chat", "Latest chat session", row.latestChatUpdatedAt, `${row.chatSessionCount} chat sessions`);
  pushWorkspaceHomeActivityItem(
    activity,
    "transferImport",
    "Latest transfer import",
    row.latestTransferImportAt,
    `${row.transferImportedRoleCount} imported roles`
  );
  pushWorkspaceHomeActivityItem(
    activity,
    "trace",
    "Latest trace record",
    row.latestTraceAt,
    `${row.providerTraceCount + row.chatTraceCount + row.traceIssueCount} trace rows`
  );

  return activity.sort((left, right) => right.occurredAt.localeCompare(left.occurredAt)).slice(0, 6);
}

// Adds an activity item only when the relevant product timestamp exists.
function pushWorkspaceHomeActivityItem(
  activity: WorkspaceHomeActivity[],
  key: WorkspaceHomeActivityKey,
  label: string,
  occurredAt: Date | null,
  detail: string
): void {
  if (occurredAt === null) {
    return;
  }

  activity.push(buildWorkspaceHomeActivityItem(key, label, occurredAt, detail));
}

// Builds one strict activity feed item.
function buildWorkspaceHomeActivityItem(
  key: WorkspaceHomeActivityKey,
  label: string,
  occurredAt: Date,
  detail: string
): WorkspaceHomeActivity {
  return {
    key,
    label,
    occurredAt: occurredAt.toISOString(),
    detail
  };
}
