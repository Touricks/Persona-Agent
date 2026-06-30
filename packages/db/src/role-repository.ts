// Repository for workspace role registry and per-source speaker binding persistence.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  speakerRoleBindingSchema,
  sourceBindingSummarySchema,
  sourceSpeakerSchema,
  workspaceRoleSchema,
  type RoleProfileClass,
  type SourceBindingSummary,
  type SourceSpeaker,
  type SpeakerRoleBinding,
  type WorkspaceRole
} from "@persona-memory/contracts";

export type RoleRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "WORKSPACE_ROLE_NOT_FOUND"
  | "SOURCE_SPEAKER_NOT_FOUND"
  | "INVALID_BINDING_REQUEST";

export interface CreateWorkspaceRoleInput {
  workspaceId: string;
  displayName: string;
  aliases?: string[];
  profileClass: RoleProfileClass;
  roleId?: string;
}

export interface UpdateWorkspaceRoleInput {
  workspaceId: string;
  roleId: string;
  displayName?: string;
  aliases?: string[];
  profileClass?: RoleProfileClass;
}

export interface NewWorkspaceRoleForBindingInput {
  displayName: string;
  aliases?: string[];
  profileClass: RoleProfileClass;
}

export interface ConfirmSourceSpeakerBindingInput {
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  action: "bind_existing" | "create_new" | "unknown" | "ignore";
  workspaceRoleId?: string;
  newRole?: NewWorkspaceRoleForBindingInput;
}

export interface ConfirmSourceSpeakerBindingResult {
  binding: SpeakerRoleBinding;
  workspaceRole?: WorkspaceRole;
}

interface Queryable {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

interface WorkspaceRoleRow {
  id: string;
  workspaceId: string;
  displayName: string;
  aliases: unknown;
  profileClass: RoleProfileClass;
  createdAt: Date;
  updatedAt: Date;
}

interface SourceSpeakerRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerLabel: string;
  sampleText: string | null;
  messageCount: number;
  createdAt: Date;
}

interface SourceBindingSummaryRow {
  sourceDocumentId: string;
  filename: string | null;
  parseStatus: "pending" | "parsed" | "warning" | "failed";
  lifecycleStatus: "staged" | "building" | "merged" | "discarded" | "failed";
  speakerCount: number;
  confirmedBindingCount: number;
  canonicalMessageCount: number;
  createdAt: Date;
}

interface SpeakerRoleBindingRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  workspaceRoleId: string | null;
  action: "bind_existing" | "create_new" | "unknown" | "ignore";
  status: "suggested" | "confirmed" | "rejected";
  confirmedByUser: boolean;
  updatedAt: Date;
}

export class RoleRepositoryError extends Error {
  readonly code: RoleRepositoryErrorCode;

  // Creates a typed repository error for role and binding API mapping.
  constructor(code: RoleRepositoryErrorCode, message: string) {
    super(message);
    this.name = "RoleRepositoryError";
    this.code = code;
  }
}

export class RoleRepository {
  private readonly pool: Pool;

  // Creates a role repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Creates a workspace role after verifying the workspace exists.
  async createWorkspaceRole(input: CreateWorkspaceRoleInput): Promise<WorkspaceRole> {
    await assertWorkspaceExists(this.pool, input.workspaceId);
    return insertWorkspaceRole(this.pool, input);
  }

  // Lists workspace roles in deterministic creation order.
  async listWorkspaceRoles(workspaceId: string): Promise<WorkspaceRole[]> {
    await assertWorkspaceExists(this.pool, workspaceId);
    const result = await this.pool.query<WorkspaceRoleRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         display_name AS "displayName",
         aliases,
         profile_class AS "profileClass",
         created_at AS "createdAt",
         updated_at AS "updatedAt"
       FROM workspace_roles
       WHERE workspace_id = $1
       ORDER BY created_at ASC, display_name ASC`,
      [workspaceId]
    );

    return result.rows.map(mapWorkspaceRoleRow);
  }

  // Updates user-owned role display fields and profile class.
  async updateWorkspaceRole(input: UpdateWorkspaceRoleInput): Promise<WorkspaceRole> {
    const current = await getWorkspaceRoleById(this.pool, input.workspaceId, input.roleId);
    if (current === undefined) {
      throw new RoleRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${input.roleId}' was not found.`);
    }

    const result = await this.pool.query<WorkspaceRoleRow>(
      `UPDATE workspace_roles
          SET display_name = $3,
              aliases = $4::jsonb,
              profile_class = $5,
              updated_at = now()
        WHERE workspace_id = $1 AND id = $2
        RETURNING
          id,
          workspace_id AS "workspaceId",
          display_name AS "displayName",
          aliases,
          profile_class AS "profileClass",
          created_at AS "createdAt",
          updated_at AS "updatedAt"`,
      [
        input.workspaceId,
        input.roleId,
        input.displayName ?? current.displayName,
        JSON.stringify(input.aliases ?? current.aliases),
        input.profileClass ?? current.profileClass
      ]
    );

    return mapWorkspaceRoleRow(requiredFirstRow(result.rows, "workspace role update"));
  }

  // Lists imported sources with source speaker and confirmed binding counts.
  async listSourceBindingSummaries(workspaceId: string): Promise<SourceBindingSummary[]> {
    await assertWorkspaceExists(this.pool, workspaceId);
    const result = await this.pool.query<SourceBindingSummaryRow>(
      `SELECT
         sd.id AS "sourceDocumentId",
         sd.filename,
         sd.parse_status AS "parseStatus",
         sd.lifecycle_status AS "lifecycleStatus",
         count(DISTINCT ss.id)::int AS "speakerCount",
         count(DISTINCT b.id)::int AS "confirmedBindingCount",
         count(DISTINCT ccm.id)::int AS "canonicalMessageCount",
         sd.created_at AS "createdAt"
       FROM source_documents sd
       LEFT JOIN source_speakers ss
         ON ss.workspace_id = sd.workspace_id
        AND ss.source_document_id = sd.id
       LEFT JOIN speaker_role_bindings b
         ON b.workspace_id = sd.workspace_id
        AND b.source_document_id = sd.id
        AND b.source_speaker_id = ss.id
        AND b.status = 'confirmed'
       LEFT JOIN canonical_conversation_messages ccm
         ON ccm.workspace_id = sd.workspace_id
        AND ccm.source_document_id = sd.id
       WHERE sd.workspace_id = $1
       GROUP BY sd.id
       ORDER BY sd.created_at DESC, sd.id DESC`,
      [workspaceId]
    );

    return result.rows.map(mapSourceBindingSummaryRow);
  }

  // Lists source-local speakers parsed for one source document.
  async listSourceSpeakers(workspaceId: string, sourceDocumentId: string): Promise<SourceSpeaker[]> {
    const result = await this.pool.query<SourceSpeakerRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         source_document_id AS "sourceDocumentId",
         source_speaker_label AS "sourceSpeakerLabel",
         sample_text AS "sampleText",
         message_count AS "messageCount",
         created_at AS "createdAt"
       FROM source_speakers
       WHERE workspace_id = $1 AND source_document_id = $2
       ORDER BY created_at ASC, source_speaker_label ASC`,
      [workspaceId, sourceDocumentId]
    );

    return result.rows.map(mapSourceSpeakerRow);
  }

  // Lists binding rows for one source document.
  async listSourceSpeakerBindings(workspaceId: string, sourceDocumentId: string): Promise<SpeakerRoleBinding[]> {
    const result = await this.pool.query<SpeakerRoleBindingRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         source_document_id AS "sourceDocumentId",
         source_speaker_id AS "sourceSpeakerId",
         workspace_role_id AS "workspaceRoleId",
         action,
         status,
         confirmed_by_user AS "confirmedByUser",
         updated_at AS "updatedAt"
       FROM speaker_role_bindings
       WHERE workspace_id = $1 AND source_document_id = $2
       ORDER BY updated_at ASC, id ASC`,
      [workspaceId, sourceDocumentId]
    );

    return result.rows.map(mapSpeakerRoleBindingRow);
  }

  // Confirms a source speaker binding, creating a role atomically when requested.
  async confirmSourceSpeakerBinding(input: ConfirmSourceSpeakerBindingInput): Promise<ConfirmSourceSpeakerBindingResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await assertSourceSpeakerExists(client, input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId);
      const workspaceRole = await resolveBindingWorkspaceRole(client, input);
      const binding = await upsertConfirmedBinding(client, input, workspaceRole?.id);
      await client.query("COMMIT");

      return workspaceRole === undefined ? { binding } : { binding, workspaceRole };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

// Inserts a workspace role and maps the returned row.
async function insertWorkspaceRole(queryable: Queryable, input: CreateWorkspaceRoleInput): Promise<WorkspaceRole> {
  const result = await queryable.query<WorkspaceRoleRow>(
    `INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class)
     VALUES ($1, $2, $3, $4::jsonb, $5)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       display_name AS "displayName",
       aliases,
       profile_class AS "profileClass",
       created_at AS "createdAt",
       updated_at AS "updatedAt"`,
    [
      input.roleId ?? prefixedId("role"),
      input.workspaceId,
      input.displayName,
      JSON.stringify(input.aliases ?? []),
      input.profileClass
    ]
  );

  return mapWorkspaceRoleRow(requiredFirstRow(result.rows, "workspace role insert"));
}

// Resolves the role affected by a binding request.
async function resolveBindingWorkspaceRole(
  client: PoolClient,
  input: ConfirmSourceSpeakerBindingInput
): Promise<WorkspaceRole | undefined> {
  if (input.action === "bind_existing") {
    if (input.workspaceRoleId === undefined) {
      throw new RoleRepositoryError("INVALID_BINDING_REQUEST", "bind_existing requires workspaceRoleId.");
    }
    const role = await getWorkspaceRoleById(client, input.workspaceId, input.workspaceRoleId);
    if (role === undefined) {
      throw new RoleRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${input.workspaceRoleId}' was not found.`);
    }
    return role;
  }

  if (input.action === "create_new") {
    if (input.newRole === undefined) {
      throw new RoleRepositoryError("INVALID_BINDING_REQUEST", "create_new requires newRole.");
    }
    const createInput: CreateWorkspaceRoleInput = {
      workspaceId: input.workspaceId,
      displayName: input.newRole.displayName,
      profileClass: input.newRole.profileClass
    };
    if (input.newRole.aliases !== undefined) {
      createInput.aliases = input.newRole.aliases;
    }

    return insertWorkspaceRole(client, createInput);
  }

  if (input.workspaceRoleId !== undefined || input.newRole !== undefined) {
    throw new RoleRepositoryError("INVALID_BINDING_REQUEST", `${input.action} cannot include role fields.`);
  }

  return undefined;
}

// Inserts or updates the current confirmed binding row for a source speaker.
async function upsertConfirmedBinding(
  client: PoolClient,
  input: ConfirmSourceSpeakerBindingInput,
  workspaceRoleId: string | undefined
): Promise<SpeakerRoleBinding> {
  const updateResult = await client.query<SpeakerRoleBindingRow>(
    `UPDATE speaker_role_bindings
        SET workspace_role_id = $4,
            action = $5,
            confirmed_by_user = true,
            updated_at = now()
      WHERE workspace_id = $1
        AND source_document_id = $2
        AND source_speaker_id = $3
        AND status = 'confirmed'
      RETURNING
        id,
        workspace_id AS "workspaceId",
        source_document_id AS "sourceDocumentId",
        source_speaker_id AS "sourceSpeakerId",
        workspace_role_id AS "workspaceRoleId",
        action,
        status,
        confirmed_by_user AS "confirmedByUser",
        updated_at AS "updatedAt"`,
    [input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId, workspaceRoleId ?? null, input.action]
  );

  const updatedRow = updateResult.rows[0];
  if (updatedRow !== undefined) {
    return mapSpeakerRoleBindingRow(updatedRow);
  }

  const insertResult = await client.query<SpeakerRoleBindingRow>(
    `INSERT INTO speaker_role_bindings
       (id, workspace_id, source_document_id, source_speaker_id, workspace_role_id, action, status, confirmed_by_user)
     VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', true)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       source_speaker_id AS "sourceSpeakerId",
       workspace_role_id AS "workspaceRoleId",
       action,
       status,
       confirmed_by_user AS "confirmedByUser",
       updated_at AS "updatedAt"`,
    [prefixedId("speaker_binding"), input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId, workspaceRoleId ?? null, input.action]
  );

  return mapSpeakerRoleBindingRow(requiredFirstRow(insertResult.rows, "speaker binding insert"));
}

// Reads a role by workspace and role id.
async function getWorkspaceRoleById(queryable: Queryable, workspaceId: string, roleId: string): Promise<WorkspaceRole | undefined> {
  const result = await queryable.query<WorkspaceRoleRow>(
    `SELECT
       id,
       workspace_id AS "workspaceId",
       display_name AS "displayName",
       aliases,
       profile_class AS "profileClass",
       created_at AS "createdAt",
       updated_at AS "updatedAt"
     FROM workspace_roles
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, roleId]
  );
  const row = result.rows[0];

  return row === undefined ? undefined : mapWorkspaceRoleRow(row);
}

// Verifies a workspace exists before role mutations.
async function assertWorkspaceExists(queryable: Queryable, workspaceId: string): Promise<void> {
  const result = await queryable.query<{ id: string }>("SELECT id FROM workspaces WHERE id = $1", [workspaceId]);
  if (result.rows[0] === undefined) {
    throw new RoleRepositoryError("WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
  }
}

// Verifies a source speaker belongs to the source and workspace being bound.
async function assertSourceSpeakerExists(
  queryable: Queryable,
  workspaceId: string,
  sourceDocumentId: string,
  sourceSpeakerId: string
): Promise<void> {
  const result = await queryable.query<{ id: string }>(
    `SELECT id
       FROM source_speakers
      WHERE workspace_id = $1 AND source_document_id = $2 AND id = $3`,
    [workspaceId, sourceDocumentId, sourceSpeakerId]
  );

  if (result.rows[0] === undefined) {
    throw new RoleRepositoryError("SOURCE_SPEAKER_NOT_FOUND", `Source speaker '${sourceSpeakerId}' was not found.`);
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

// Maps a PostgreSQL workspace role row into the public role DTO.
function mapWorkspaceRoleRow(row: WorkspaceRoleRow): WorkspaceRole {
  return workspaceRoleSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    displayName: row.displayName,
    aliases: parseStringArray(row.aliases),
    profileClass: row.profileClass,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

// Maps a PostgreSQL source speaker row into the public speaker DTO.
function mapSourceSpeakerRow(row: SourceSpeakerRow): SourceSpeaker {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    sourceSpeakerLabel: row.sourceSpeakerLabel,
    messageCount: row.messageCount,
    createdAt: row.createdAt.toISOString()
  };

  return sourceSpeakerSchema.parse(row.sampleText === null ? dto : { ...dto, sampleText: row.sampleText });
}

// Maps a source binding summary row into the public role registry read model.
function mapSourceBindingSummaryRow(row: SourceBindingSummaryRow): SourceBindingSummary {
  const dto = {
    sourceDocumentId: row.sourceDocumentId,
    parseStatus: row.parseStatus,
    lifecycleStatus: row.lifecycleStatus,
    speakerCount: row.speakerCount,
    confirmedBindingCount: row.confirmedBindingCount,
    canonicalMessageCount: row.canonicalMessageCount,
    createdAt: row.createdAt.toISOString()
  };

  return sourceBindingSummarySchema.parse(row.filename === null ? dto : { ...dto, filename: row.filename });
}

// Maps a PostgreSQL speaker binding row into the public binding DTO.
function mapSpeakerRoleBindingRow(row: SpeakerRoleBindingRow): SpeakerRoleBinding {
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    sourceSpeakerId: row.sourceSpeakerId,
    action: row.action,
    status: row.status,
    confirmedByUser: row.confirmedByUser,
    updatedAt: row.updatedAt.toISOString()
  };

  return speakerRoleBindingSchema.parse(
    row.workspaceRoleId === null ? dto : { ...dto, workspaceRoleId: row.workspaceRoleId }
  );
}

// Parses JSONB arrays from pg into a string array for role aliases.
function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}
