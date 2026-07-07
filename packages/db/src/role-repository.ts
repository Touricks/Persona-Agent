// Repository for workspace role registry and per-source speaker binding persistence.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  speakerBindingDraftSchema,
  speakerRoleBindingSchema,
  sourceBindingSummarySchema,
  sourceSpeakerSchema,
  workspaceRoleSchema,
  type SaveSpeakerBindingDraftRequest,
  type SourceBindingSummary,
  type SourceRetentionPolicy,
  type SourceSpeaker,
  type SpeakerBindingDecision,
  type SpeakerBindingDraft,
  type SpeakerBindingDraftDecision,
  type SpeakerRoleBinding,
  type WorkspaceRole,
  type WorkspaceRoleOrigin
} from "@persona-memory/contracts";

export type RoleRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "WORKSPACE_ROLE_NOT_FOUND"
  | "ROLE_PROFILE_CLASS_NOT_ALLOWED"
  | "USER_SELF_ROLE_ALREADY_EXISTS"
  | "SOURCE_NOT_FOUND"
  | "SOURCE_SPEAKER_NOT_FOUND"
  | "SOURCE_DELETE_NOT_ALLOWED"
  | "SOURCE_ALREADY_PROCESSED"
  | "BINDING_DECISION_INVALID"
  | "BINDING_EXISTING_ROLE_REQUIRED"
  | "BINDING_ROLE_CLASS_MISMATCH"
  | "BINDING_DISPLAY_NAME_REQUIRED"
  | "DRAFT_DISPLAY_NAME_TAKEN"
  | "DRAFT_ORIGIN_INVALID"
  | "INVALID_BINDING_REQUEST"
  | "ROLE_UPGRADE_NOT_ALLOWED";

export interface CreateWorkspaceRoleInput {
  workspaceId: string;
  displayName: string;
  note?: string;
  aliases?: string[];
  profileClass: WorkspaceRole["profileClass"];
  identityKind?: WorkspaceRole["identityKind"];
  // ADR-020: sticky Transfer provenance persisted at import time; locally created roles omit it.
  origin?: WorkspaceRoleOrigin;
  roleId?: string;
}

export interface UpdateWorkspaceRoleInput {
  workspaceId: string;
  roleId: string;
  displayName?: string;
  note?: string;
}

export interface CommitSourceSpeakerBindingsInput {
  workspaceId: string;
  sourceDocumentId: string;
}

export interface SaveSpeakerBindingDraftInput {
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  request: SaveSpeakerBindingDraftRequest;
}

export interface SourceRawArtifactReference {
  workspaceId: string;
  sourceDocumentId: string;
  retentionPolicy: SourceRetentionPolicy;
  storageKey?: string;
  storageUri?: string;
}

export interface CommitSourceSpeakerBindingsResult {
  bindings: SpeakerRoleBinding[];
  workspaceRoles: WorkspaceRole[];
  rawArtifactToDiscard?: SourceRawArtifactReference;
}

export interface PendingSourceDeletionTarget {
  sourceDocumentId: string;
  rawArtifact?: SourceRawArtifactReference;
}

type StoredBindingAction = SpeakerBindingDecision | "bind_existing" | "create_new" | "unknown" | "ignore";

// Minimal pg surface accepted by transaction-scoped helpers (a Pool or a PoolClient both satisfy it).
export interface RoleQueryable {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

type Queryable = RoleQueryable;

interface WorkspaceRoleRow {
  id: string;
  workspaceId: string;
  displayName: string;
  note: string;
  aliases: unknown;
  profileClass: string;
  identityKind: string;
  originWorkspaceId: string | null;
  originRoleId: string | null;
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

interface SourceBindingStateRow {
  workspaceId: string;
  sourceDocumentId: string;
  retentionPolicy: SourceRetentionPolicy;
  storageUri: string | null;
  sourceManifest: unknown;
  speakerCount: number;
  confirmedBindingCount: number;
}

interface SpeakerRoleBindingRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  workspaceRoleId: string | null;
  workspaceRoleProfileClass?: string | null;
  action: StoredBindingAction;
  status: "suggested" | "confirmed" | "rejected";
  confirmedByUser: boolean;
  updatedAt: Date;
}

interface SpeakerBindingDraftRow {
  id: string;
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  decision: SpeakerBindingDraftDecision;
  workspaceRoleId: string | null;
  displayName: string | null;
  note: string;
  originSourceSpeakerId: string | null;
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

  // Creates a target or context workspace role after verifying the workspace exists.
  async createWorkspaceRole(input: CreateWorkspaceRoleInput): Promise<WorkspaceRole> {
    await assertWorkspaceExists(this.pool, input.workspaceId);
    assertRegistryProfileClass(input.profileClass);
    assertDisplayName(input.displayName, "Role displayName is required.");
    try {
      return await insertWorkspaceRole(this.pool, input);
    } catch (error) {
      const mapped = mapWorkspaceRoleUniqueViolation(error, input.displayName);
      if (mapped !== undefined) {
        throw mapped;
      }
      throw error;
    }
  }

  // Lists target and context workspace roles in deterministic creation order.
  async listWorkspaceRoles(workspaceId: string): Promise<WorkspaceRole[]> {
    await assertWorkspaceExists(this.pool, workspaceId);
    const result = await this.pool.query<WorkspaceRoleRow>(
      `SELECT
         id,
         workspace_id AS "workspaceId",
         display_name AS "displayName",
         note,
         aliases,
         profile_class AS "profileClass",
         identity_kind AS "identityKind",
       origin_workspace_id AS "originWorkspaceId",
       origin_role_id AS "originRoleId",
         created_at AS "createdAt",
         updated_at AS "updatedAt"
       FROM workspace_roles
       WHERE workspace_id = $1
         AND profile_class IN ('target', 'context')
       ORDER BY created_at ASC, display_name ASC`,
      [workspaceId]
    );

    return result.rows.map(mapWorkspaceRoleRow);
  }

  // Updates user-owned role display fields.
  async updateWorkspaceRole(input: UpdateWorkspaceRoleInput): Promise<WorkspaceRole> {
    const current = await getWorkspaceRoleById(this.pool, input.workspaceId, input.roleId);
    if (current === undefined) {
      throw new RoleRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${input.roleId}' was not found.`);
    }
    if (current.profileClass !== "target" && current.profileClass !== "context") {
      throw new RoleRepositoryError("ROLE_PROFILE_CLASS_NOT_ALLOWED", `Workspace role '${input.roleId}' is not editable in Role Registry.`);
    }
    if (input.displayName !== undefined) {
      assertDisplayName(input.displayName, "Role displayName is required.");
    }

    const result = await this.pool.query<WorkspaceRoleRow>(
      `UPDATE workspace_roles
          SET display_name = $3,
              note = $4,
              updated_at = now()
        WHERE workspace_id = $1 AND id = $2
        RETURNING
          id,
          workspace_id AS "workspaceId",
          display_name AS "displayName",
          note,
          aliases,
          profile_class AS "profileClass",
          identity_kind AS "identityKind",
       origin_workspace_id AS "originWorkspaceId",
       origin_role_id AS "originRoleId",
          created_at AS "createdAt",
          updated_at AS "updatedAt"`,
      [input.workspaceId, input.roleId, input.displayName ?? current.displayName, input.note ?? current.note]
    );

    return mapWorkspaceRoleRow(requiredFirstRow(result.rows, "workspace role update"));
  }

  // ADR-020 Q8: the only legal profileClass change (context→target), triggered exclusively by the
  // Transfer import path. See upgradeRoleClassToTarget for the direction-locking SQL predicate.
  async upgradeRoleClassToTarget(workspaceId: string, roleId: string): Promise<void> {
    await upgradeRoleClassToTarget(this.pool, workspaceId, roleId);
  }

  // Lists imported sources with source speaker, binding progress, and deletion eligibility.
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
         b.id,
         b.workspace_id AS "workspaceId",
         b.source_document_id AS "sourceDocumentId",
         b.source_speaker_id AS "sourceSpeakerId",
         b.workspace_role_id AS "workspaceRoleId",
         wr.profile_class AS "workspaceRoleProfileClass",
         b.action,
         b.status,
         b.confirmed_by_user AS "confirmedByUser",
         b.updated_at AS "updatedAt"
       FROM speaker_role_bindings b
       LEFT JOIN workspace_roles wr
         ON wr.workspace_id = b.workspace_id
        AND wr.id = b.workspace_role_id
       WHERE b.workspace_id = $1 AND b.source_document_id = $2
       ORDER BY b.updated_at ASC, b.id ASC`,
      [workspaceId, sourceDocumentId]
    );

    return result.rows.map(mapSpeakerRoleBindingRow);
  }

  // Saves or replaces one speaker's binding draft without creating roles or effective bindings.
  async saveSpeakerBindingDraft(input: SaveSpeakerBindingDraftInput): Promise<SpeakerBindingDraft> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const sourceState = await readSourceBindingState(client, input.workspaceId, input.sourceDocumentId, true);
      if (isSourceProcessed(sourceState)) {
        throw new RoleRepositoryError("SOURCE_ALREADY_PROCESSED", `Source '${input.sourceDocumentId}' is already processed.`);
      }
      await assertSourceSpeakerExists(client, input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId);
      const columns = await validateDraftRequestColumns(client, input);
      const draft = await upsertSpeakerBindingDraft(client, input, columns);
      await client.query("COMMIT");

      return draft;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Lists saved binding drafts for one source document.
  async listSourceSpeakerBindingDrafts(workspaceId: string, sourceDocumentId: string): Promise<SpeakerBindingDraft[]> {
    const result = await this.pool.query<SpeakerBindingDraftRow>(
      `${selectSpeakerBindingDraftSql}
       WHERE workspace_id = $1 AND source_document_id = $2
       ORDER BY updated_at ASC, id ASC`,
      [workspaceId, sourceDocumentId]
    );

    return result.rows.map(mapSpeakerBindingDraftRow);
  }

  // Commits every saved speaker binding draft for one source document in a single transaction.
  async commitSourceSpeakerBindings(input: CommitSourceSpeakerBindingsInput): Promise<CommitSourceSpeakerBindingsResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const sourceState = await readSourceBindingState(client, input.workspaceId, input.sourceDocumentId, true);
      if (isSourceProcessed(sourceState)) {
        throw new RoleRepositoryError("SOURCE_ALREADY_PROCESSED", `Source '${input.sourceDocumentId}' is already processed.`);
      }

      const sourceSpeakers = await listSourceSpeakerRowsForUpdate(client, input.workspaceId, input.sourceDocumentId);
      const drafts = await listDraftRowsForUpdate(client, input.workspaceId, input.sourceDocumentId);
      const draftsBySpeakerId = validateCompleteDraftSet(drafts, sourceSpeakers);

      const createdRoleBySpeakerId = new Map<string, WorkspaceRole>();
      const workspaceRoles: WorkspaceRole[] = [];
      for (const draft of drafts) {
        if (draft.decision !== "create_new_target" && draft.decision !== "create_new_context") {
          continue;
        }
        const displayName = draft.displayName ?? "";
        assertDisplayName(displayName, "create_new drafts require displayName.");
        const role = await insertDraftWorkspaceRole(client, {
          workspaceId: input.workspaceId,
          displayName,
          note: draft.note,
          profileClass: draft.decision === "create_new_target" ? "target" : "context"
        });
        createdRoleBySpeakerId.set(draft.sourceSpeakerId, role);
        workspaceRoles.push(role);
      }

      const bindings: SpeakerRoleBinding[] = [];
      const includedRoleIds = new Set(workspaceRoles.map((role) => role.id));
      for (const speaker of sourceSpeakers) {
        const draft = draftsBySpeakerId.get(speaker.id);
        if (draft === undefined) {
          throw new RoleRepositoryError("BINDING_DECISION_INVALID", `Source speaker '${speaker.id}' is missing a saved draft.`);
        }
        const resolved = resolveDraftBindingRole(draft, draftsBySpeakerId, createdRoleBySpeakerId);
        const resolvedRole =
          resolved.kind === "existing"
            ? await getExistingBindingRole(client, input.workspaceId, resolved.roleId, resolved.expectedClass)
            : resolved.role;
        if (resolvedRole !== undefined && !includedRoleIds.has(resolvedRole.id)) {
          includedRoleIds.add(resolvedRole.id);
          workspaceRoles.push(resolvedRole);
        }
        const bindingInput: UpsertConfirmedBindingInput = {
          workspaceId: input.workspaceId,
          sourceDocumentId: input.sourceDocumentId,
          sourceSpeakerId: speaker.id,
          action: resolved.action
        };
        if (resolvedRole !== undefined) {
          bindingInput.workspaceRoleId = resolvedRole.id;
        }
        bindings.push(await upsertConfirmedBinding(client, bindingInput));
      }

      await client.query(
        "DELETE FROM source_speaker_binding_drafts WHERE workspace_id = $1 AND source_document_id = $2",
        [input.workspaceId, input.sourceDocumentId]
      );
      await client.query("COMMIT");
      const rawArtifactToDiscard = sourceRawArtifactReferenceFromState(sourceState);

      return rawArtifactToDiscard === undefined ? { bindings, workspaceRoles } : { bindings, workspaceRoles, rawArtifactToDiscard };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Returns the raw artifact reference for a pending unbound source that may be deleted.
  async getPendingSourceDeletionTarget(workspaceId: string, sourceDocumentId: string): Promise<PendingSourceDeletionTarget> {
    const sourceState = await readSourceBindingState(this.pool, workspaceId, sourceDocumentId, false);
    assertSourceCanBeDeleted(sourceState);
    const rawArtifact = sourceRawArtifactReferenceFromState(sourceState);

    return rawArtifact === undefined ? { sourceDocumentId } : { sourceDocumentId, rawArtifact };
  }

  // Deletes a pending source after the caller has removed its raw artifact.
  async deletePendingSource(workspaceId: string, sourceDocumentId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const sourceState = await readSourceBindingState(client, workspaceId, sourceDocumentId, true);
      assertSourceCanBeDeleted(sourceState);
      await client.query("DELETE FROM source_documents WHERE workspace_id = $1 AND id = $2", [workspaceId, sourceDocumentId]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  // Clears the raw source artifact pointer after external artifact deletion succeeds.
  async clearSourceRawArtifactReference(workspaceId: string, sourceDocumentId: string): Promise<void> {
    await this.pool.query(
      `UPDATE source_documents
          SET storage_uri = NULL,
              source_manifest = source_manifest - 'storageKey',
              updated_at = now()
        WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, sourceDocumentId]
    );
  }
}

interface UpsertConfirmedBindingInput {
  workspaceId: string;
  sourceDocumentId: string;
  sourceSpeakerId: string;
  action: SpeakerBindingDecision;
  workspaceRoleId?: string;
}

// Inserts a workspace role and maps the returned row.
async function insertWorkspaceRole(queryable: Queryable, input: CreateWorkspaceRoleInput): Promise<WorkspaceRole> {
  const result = await queryable.query<WorkspaceRoleRow>(
    `INSERT INTO workspace_roles (id, workspace_id, display_name, note, aliases, profile_class, identity_kind, origin_workspace_id, origin_role_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       display_name AS "displayName",
       note,
       aliases,
       profile_class AS "profileClass",
       identity_kind AS "identityKind",
       origin_workspace_id AS "originWorkspaceId",
       origin_role_id AS "originRoleId",
       created_at AS "createdAt",
       updated_at AS "updatedAt"`,
    [
      input.roleId ?? prefixedId("role"),
      input.workspaceId,
      input.displayName.trim(),
      input.note ?? "",
      JSON.stringify(input.aliases ?? []),
      input.profileClass,
      input.identityKind ?? "imported",
      input.origin?.workspaceId ?? null,
      input.origin?.roleId ?? null
    ]
  );

  return mapWorkspaceRoleRow(requiredFirstRow(result.rows, "workspace role insert"));
}

// ADR-020 Q8: single-direction upgrade context→target. The WHERE predicate locks the direction and
// doubles as concurrency protection — 0 affected rows (missing role, already target, other-class,
// or a concurrent upgrade) throws the typed error. Only the Transfer import transaction may call
// this; the public role update API and updateWorkspaceRoleRequestSchema stay unchanged.
export async function upgradeRoleClassToTarget(queryable: Queryable, workspaceId: string, roleId: string): Promise<void> {
  const result = await queryable.query(
    `UPDATE workspace_roles
        SET profile_class = 'target',
            updated_at = now()
      WHERE workspace_id = $1 AND id = $2 AND profile_class = 'context'`,
    [workspaceId, roleId]
  );
  if ((result.rowCount ?? 0) === 0) {
    throw new RoleRepositoryError(
      "ROLE_UPGRADE_NOT_ALLOWED",
      `Workspace role '${roleId}' cannot be upgraded to target: it is not an existing context role in this workspace.`
    );
  }
}

const selectSpeakerBindingDraftSql = `SELECT
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       source_speaker_id AS "sourceSpeakerId",
       decision,
       workspace_role_id AS "workspaceRoleId",
       display_name AS "displayName",
       note,
       origin_source_speaker_id AS "originSourceSpeakerId",
       updated_at AS "updatedAt"
     FROM source_speaker_binding_drafts`;

interface DraftColumnValues {
  decision: SpeakerBindingDraftDecision;
  workspaceRoleId: string | null;
  displayName: string | null;
  note: string;
  originSourceSpeakerId: string | null;
}

// Validates one draft request against roles, sibling drafts, and origin drafts, returning storable columns.
async function validateDraftRequestColumns(client: PoolClient, input: SaveSpeakerBindingDraftInput): Promise<DraftColumnValues> {
  const { request } = input;
  const emptyColumns: DraftColumnValues = {
    decision: request.decision,
    workspaceRoleId: null,
    displayName: null,
    note: "",
    originSourceSpeakerId: null
  };

  if (request.decision === "other") {
    return emptyColumns;
  }

  if (request.decision === "bind_existing_target" || request.decision === "bind_existing_context") {
    const expectedClass = request.decision === "bind_existing_target" ? "target" : "context";
    const role = await getExistingBindingRole(client, input.workspaceId, request.roleId, expectedClass);
    return { ...emptyColumns, workspaceRoleId: role.id };
  }

  if (request.decision === "bind_draft_person") {
    if (request.originSourceSpeakerId === input.sourceSpeakerId) {
      throw new RoleRepositoryError("DRAFT_ORIGIN_INVALID", "A speaker cannot bind to their own draft person.");
    }
    const originResult = await client.query<SpeakerBindingDraftRow>(
      `${selectSpeakerBindingDraftSql}
       WHERE workspace_id = $1 AND source_document_id = $2 AND source_speaker_id = $3`,
      [input.workspaceId, input.sourceDocumentId, request.originSourceSpeakerId]
    );
    const originDraft = originResult.rows[0];
    if (originDraft === undefined || (originDraft.decision !== "create_new_target" && originDraft.decision !== "create_new_context")) {
      throw new RoleRepositoryError(
        "DRAFT_ORIGIN_INVALID",
        `Source speaker '${request.originSourceSpeakerId}' has no saved create_new draft to bind to.`
      );
    }
    return { ...emptyColumns, originSourceSpeakerId: request.originSourceSpeakerId };
  }

  assertDisplayName(request.displayName, "create_new drafts require displayName.");
  const displayName = request.displayName.trim();
  await assertDraftDisplayNameAvailable(client, input, displayName);

  return { ...emptyColumns, displayName, note: request.note ?? "" };
}

// Rejects a create_new draft displayName already used by a workspace role or another speaker's draft.
async function assertDraftDisplayNameAvailable(client: PoolClient, input: SaveSpeakerBindingDraftInput, displayName: string): Promise<void> {
  const roleResult = await client.query<{ id: string }>(
    "SELECT id FROM workspace_roles WHERE workspace_id = $1 AND display_name = $2",
    [input.workspaceId, displayName]
  );
  if (roleResult.rows[0] !== undefined) {
    throw new RoleRepositoryError("DRAFT_DISPLAY_NAME_TAKEN", `Display name '${displayName}' is already registered in this workspace.`);
  }

  const draftResult = await client.query<{ id: string }>(
    `SELECT id
       FROM source_speaker_binding_drafts
      WHERE workspace_id = $1
        AND source_document_id = $2
        AND source_speaker_id <> $3
        AND decision IN ('create_new_target', 'create_new_context')
        AND display_name = $4`,
    [input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId, displayName]
  );
  if (draftResult.rows[0] !== undefined) {
    throw new RoleRepositoryError("DRAFT_DISPLAY_NAME_TAKEN", `Display name '${displayName}' is already registered by another speaker's draft.`);
  }
}

// Inserts or replaces the draft row for one source speaker.
async function upsertSpeakerBindingDraft(
  client: PoolClient,
  input: SaveSpeakerBindingDraftInput,
  columns: DraftColumnValues
): Promise<SpeakerBindingDraft> {
  const updateResult = await client.query<SpeakerBindingDraftRow>(
    `UPDATE source_speaker_binding_drafts
        SET decision = $2,
            workspace_role_id = $3,
            display_name = $4,
            note = $5,
            origin_source_speaker_id = $6,
            updated_at = now()
      WHERE source_speaker_id = $1
      RETURNING
        id,
        workspace_id AS "workspaceId",
        source_document_id AS "sourceDocumentId",
        source_speaker_id AS "sourceSpeakerId",
        decision,
        workspace_role_id AS "workspaceRoleId",
        display_name AS "displayName",
        note,
        origin_source_speaker_id AS "originSourceSpeakerId",
        updated_at AS "updatedAt"`,
    [input.sourceSpeakerId, columns.decision, columns.workspaceRoleId, columns.displayName, columns.note, columns.originSourceSpeakerId]
  );
  const updatedRow = updateResult.rows[0];
  if (updatedRow !== undefined) {
    return mapSpeakerBindingDraftRow(updatedRow);
  }

  const insertResult = await client.query<SpeakerBindingDraftRow>(
    `INSERT INTO source_speaker_binding_drafts
       (id, workspace_id, source_document_id, source_speaker_id, decision, workspace_role_id, display_name, note, origin_source_speaker_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       source_document_id AS "sourceDocumentId",
       source_speaker_id AS "sourceSpeakerId",
       decision,
       workspace_role_id AS "workspaceRoleId",
       display_name AS "displayName",
       note,
       origin_source_speaker_id AS "originSourceSpeakerId",
       updated_at AS "updatedAt"`,
    [
      prefixedId("binding_draft"),
      input.workspaceId,
      input.sourceDocumentId,
      input.sourceSpeakerId,
      columns.decision,
      columns.workspaceRoleId,
      columns.displayName,
      columns.note,
      columns.originSourceSpeakerId
    ]
  );

  return mapSpeakerBindingDraftRow(requiredFirstRow(insertResult.rows, "speaker binding draft insert"));
}

// Lists and locks draft rows for a binding commit transaction.
async function listDraftRowsForUpdate(client: PoolClient, workspaceId: string, sourceDocumentId: string): Promise<SpeakerBindingDraftRow[]> {
  const result = await client.query<SpeakerBindingDraftRow>(
    `${selectSpeakerBindingDraftSql}
     WHERE workspace_id = $1 AND source_document_id = $2
     ORDER BY updated_at ASC, id ASC
     FOR UPDATE`,
    [workspaceId, sourceDocumentId]
  );

  return result.rows;
}

// Verifies a source speaker belongs to the workspace and source document.
async function assertSourceSpeakerExists(
  client: PoolClient,
  workspaceId: string,
  sourceDocumentId: string,
  sourceSpeakerId: string
): Promise<void> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM source_speakers WHERE workspace_id = $1 AND source_document_id = $2 AND id = $3",
    [workspaceId, sourceDocumentId, sourceSpeakerId]
  );
  if (result.rows[0] === undefined) {
    throw new RoleRepositoryError("SOURCE_SPEAKER_NOT_FOUND", `Source speaker '${sourceSpeakerId}' was not found.`);
  }
}

// Inserts a role for a create_new draft, mapping concurrent display-name collisions to a typed error.
async function insertDraftWorkspaceRole(client: PoolClient, input: CreateWorkspaceRoleInput): Promise<WorkspaceRole> {
  try {
    return await insertWorkspaceRole(client, input);
  } catch (error) {
    const mapped = mapWorkspaceRoleUniqueViolation(error, input.displayName);
    if (mapped !== undefined) {
      throw mapped;
    }
    throw error;
  }
}

// Dispatches a workspace_roles unique-constraint violation to its typed repository error by constraint name.
function mapWorkspaceRoleUniqueViolation(error: unknown, displayName: string): RoleRepositoryError | undefined {
  if (!isUniqueViolation(error)) {
    return undefined;
  }
  const constraint = (error as { constraint?: unknown }).constraint;
  if (constraint === "workspace_roles_user_self_unique_idx") {
    return new RoleRepositoryError("USER_SELF_ROLE_ALREADY_EXISTS", "This workspace already has a self persona (user_self).");
  }

  return new RoleRepositoryError("DRAFT_DISPLAY_NAME_TAKEN", `Display name '${displayName.trim()}' is already registered in this workspace.`);
}

type ResolvedDraftBinding =
  | { kind: "none"; action: SpeakerBindingDecision; role: undefined }
  | { kind: "role"; action: SpeakerBindingDecision; role: WorkspaceRole }
  | { kind: "existing"; action: SpeakerBindingDecision; roleId: string; expectedClass: WorkspaceRole["profileClass"] };

// Resolves one saved draft into the binding action and role reference to persist.
function resolveDraftBindingRole(
  draft: SpeakerBindingDraftRow,
  draftsBySpeakerId: ReadonlyMap<string, SpeakerBindingDraftRow>,
  createdRoleBySpeakerId: ReadonlyMap<string, WorkspaceRole>
): ResolvedDraftBinding {
  if (draft.decision === "other") {
    return { kind: "none", action: "other", role: undefined };
  }

  if (draft.decision === "create_new_target" || draft.decision === "create_new_context") {
    const role = createdRoleBySpeakerId.get(draft.sourceSpeakerId);
    if (role === undefined) {
      throw new Error(`Expected a created role for speaker '${draft.sourceSpeakerId}'.`);
    }
    return { kind: "role", action: draft.decision, role };
  }

  if (draft.decision === "bind_existing_target" || draft.decision === "bind_existing_context") {
    if (draft.workspaceRoleId === null) {
      throw new RoleRepositoryError(
        "BINDING_EXISTING_ROLE_REQUIRED",
        `Saved draft for speaker '${draft.sourceSpeakerId}' no longer references an existing role.`
      );
    }
    return {
      kind: "existing",
      action: draft.decision,
      roleId: draft.workspaceRoleId,
      expectedClass: draft.decision === "bind_existing_target" ? "target" : "context"
    };
  }

  const originDraft = draft.originSourceSpeakerId === null ? undefined : draftsBySpeakerId.get(draft.originSourceSpeakerId);
  if (originDraft === undefined || (originDraft.decision !== "create_new_target" && originDraft.decision !== "create_new_context")) {
    throw new RoleRepositoryError(
      "DRAFT_ORIGIN_INVALID",
      `Saved draft for speaker '${draft.sourceSpeakerId}' points at a speaker without a create_new draft.`
    );
  }
  const originRole = createdRoleBySpeakerId.get(originDraft.sourceSpeakerId);
  if (originRole === undefined) {
    throw new Error(`Expected a created role for origin speaker '${originDraft.sourceSpeakerId}'.`);
  }

  return {
    kind: "role",
    action: originDraft.decision === "create_new_target" ? "bind_existing_target" : "bind_existing_context",
    role: originRole
  };
}

// Detects a PostgreSQL unique-constraint violation.
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === "23505";
}

// Maps a PostgreSQL draft row into the public draft DTO.
function mapSpeakerBindingDraftRow(row: SpeakerBindingDraftRow): SpeakerBindingDraft {
  const dto: Record<string, unknown> = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    sourceSpeakerId: row.sourceSpeakerId,
    decision: row.decision,
    note: row.note,
    updatedAt: row.updatedAt.toISOString()
  };
  if (row.workspaceRoleId !== null) {
    dto.roleId = row.workspaceRoleId;
  }
  if (row.displayName !== null) {
    dto.displayName = row.displayName;
  }
  if (row.originSourceSpeakerId !== null) {
    dto.originSourceSpeakerId = row.originSourceSpeakerId;
  }

  return speakerBindingDraftSchema.parse(dto);
}

// Reads and validates an existing target or context role for binding.
async function getExistingBindingRole(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  expectedClass: WorkspaceRole["profileClass"]
): Promise<WorkspaceRole> {
  const role = await getWorkspaceRoleById(queryable, workspaceId, roleId);
  if (role === undefined) {
    throw new RoleRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${roleId}' was not found.`);
  }
  if (role.profileClass !== expectedClass) {
    throw new RoleRepositoryError("BINDING_ROLE_CLASS_MISMATCH", `Workspace role '${roleId}' is not classified as ${expectedClass}.`);
  }

  return role;
}

// Inserts or updates the current confirmed binding row for a source speaker.
async function upsertConfirmedBinding(client: PoolClient, input: UpsertConfirmedBindingInput): Promise<SpeakerRoleBinding> {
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
    [input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId, input.workspaceRoleId ?? null, input.action]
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
    [prefixedId("speaker_binding"), input.workspaceId, input.sourceDocumentId, input.sourceSpeakerId, input.workspaceRoleId ?? null, input.action]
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
       note,
       aliases,
       profile_class AS "profileClass",
       identity_kind AS "identityKind",
       origin_workspace_id AS "originWorkspaceId",
       origin_role_id AS "originRoleId",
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

// Reads source binding state and optionally locks the source document row.
async function readSourceBindingState(
  queryable: Queryable,
  workspaceId: string,
  sourceDocumentId: string,
  lockSource: boolean
): Promise<SourceBindingStateRow> {
  const result = await queryable.query<SourceBindingStateRow>(
    `SELECT
       sd.workspace_id AS "workspaceId",
       sd.id AS "sourceDocumentId",
       sd.retention_policy AS "retentionPolicy",
       sd.storage_uri AS "storageUri",
       sd.source_manifest AS "sourceManifest",
       (SELECT count(*)::int
          FROM source_speakers ss
         WHERE ss.workspace_id = sd.workspace_id
           AND ss.source_document_id = sd.id) AS "speakerCount",
       (SELECT count(*)::int
          FROM speaker_role_bindings b
         WHERE b.workspace_id = sd.workspace_id
           AND b.source_document_id = sd.id
           AND b.status = 'confirmed') AS "confirmedBindingCount"
     FROM source_documents sd
     WHERE sd.workspace_id = $1 AND sd.id = $2
     ${lockSource ? "FOR UPDATE" : ""}`,
    [workspaceId, sourceDocumentId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new RoleRepositoryError("SOURCE_NOT_FOUND", `Source '${sourceDocumentId}' was not found.`);
  }

  return row;
}

// Lists source speaker rows and locks them for a binding transaction.
async function listSourceSpeakerRowsForUpdate(
  client: PoolClient,
  workspaceId: string,
  sourceDocumentId: string
): Promise<SourceSpeakerRow[]> {
  const result = await client.query<SourceSpeakerRow>(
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
     ORDER BY created_at ASC, source_speaker_label ASC
     FOR UPDATE`,
    [workspaceId, sourceDocumentId]
  );

  return result.rows;
}

// Verifies every source speaker has exactly one saved draft and indexes drafts by speaker.
function validateCompleteDraftSet(
  drafts: readonly SpeakerBindingDraftRow[],
  sourceSpeakers: readonly SourceSpeakerRow[]
): Map<string, SpeakerBindingDraftRow> {
  const speakerIds = new Set(sourceSpeakers.map((speaker) => speaker.id));
  const draftsBySpeakerId = new Map<string, SpeakerBindingDraftRow>();
  for (const draft of drafts) {
    if (!speakerIds.has(draft.sourceSpeakerId)) {
      throw new RoleRepositoryError("SOURCE_SPEAKER_NOT_FOUND", `Source speaker '${draft.sourceSpeakerId}' was not found.`);
    }
    draftsBySpeakerId.set(draft.sourceSpeakerId, draft);
  }

  for (const speakerId of speakerIds) {
    if (!draftsBySpeakerId.has(speakerId)) {
      throw new RoleRepositoryError("BINDING_DECISION_INVALID", `Source speaker '${speakerId}' is missing a saved draft.`);
    }
  }

  return draftsBySpeakerId;
}

// Verifies a source is still pending and has no confirmed binding rows before deletion.
function assertSourceCanBeDeleted(sourceState: SourceBindingStateRow): void {
  if (isSourceProcessed(sourceState)) {
    throw new RoleRepositoryError("SOURCE_DELETE_NOT_ALLOWED", `Processed source '${sourceState.sourceDocumentId}' cannot be deleted.`);
  }
  if (sourceState.confirmedBindingCount > 0) {
    throw new RoleRepositoryError("SOURCE_DELETE_NOT_ALLOWED", `Partially bound source '${sourceState.sourceDocumentId}' cannot be deleted.`);
  }
}

// Calculates whether a source should be treated as processed for Role Registry reads.
function isSourceProcessed(sourceState: Pick<SourceBindingStateRow, "speakerCount" | "confirmedBindingCount">): boolean {
  return sourceState.speakerCount > 0 && sourceState.confirmedBindingCount >= sourceState.speakerCount;
}

// Builds the raw artifact reference that must be discarded for discard-after-merge policy.
function sourceRawArtifactReferenceFromState(sourceState: SourceBindingStateRow): SourceRawArtifactReference | undefined {
  if (sourceState.retentionPolicy !== "discard_after_successful_merge") {
    return undefined;
  }
  const manifest = parseRecord(sourceState.sourceManifest);
  const storageKey = typeof manifest.storageKey === "string" && manifest.storageKey.length > 0 ? manifest.storageKey : undefined;
  if (storageKey === undefined && sourceState.storageUri === null) {
    return undefined;
  }

  const reference: SourceRawArtifactReference = {
    workspaceId: sourceState.workspaceId,
    sourceDocumentId: sourceState.sourceDocumentId,
    retentionPolicy: sourceState.retentionPolicy
  };
  if (storageKey !== undefined) {
    reference.storageKey = storageKey;
  }
  if (sourceState.storageUri !== null) {
    reference.storageUri = sourceState.storageUri;
  }

  return reference;
}

// Verifies a role profile class can appear in Role Registry responses.
function assertRegistryProfileClass(profileClass: string): asserts profileClass is WorkspaceRole["profileClass"] {
  if (profileClass !== "target" && profileClass !== "context") {
    throw new RoleRepositoryError("ROLE_PROFILE_CLASS_NOT_ALLOWED", `Workspace roles may only be target or context.`);
  }
}

// Verifies a user-owned display name is not blank after trimming.
function assertDisplayName(displayName: string, message: string): void {
  if (displayName.trim().length === 0) {
    throw new RoleRepositoryError("BINDING_DISPLAY_NAME_REQUIRED", message);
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
  assertRegistryProfileClass(row.profileClass);

  return workspaceRoleSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    displayName: row.displayName,
    note: row.note,
    aliases: parseStringArray(row.aliases),
    profileClass: row.profileClass,
    identityKind: normalizeIdentityKind(row.identityKind),
    ...(row.originWorkspaceId === null || row.originRoleId === null
      ? {}
      : { origin: { workspaceId: row.originWorkspaceId, roleId: row.originRoleId } }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

// Narrows the stored identity_kind column to the public identity kind vocabulary.
function normalizeIdentityKind(identityKind: string): WorkspaceRole["identityKind"] {
  return identityKind === "user_self" ? "user_self" : "imported";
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
  const bindingStatus = isSourceProcessed(row) ? "processed" : "pending";
  const dto = {
    sourceDocumentId: row.sourceDocumentId,
    parseStatus: row.parseStatus,
    lifecycleStatus: row.lifecycleStatus,
    bindingStatus,
    canDelete: bindingStatus === "pending" && row.confirmedBindingCount === 0,
    speakerCount: row.speakerCount,
    confirmedBindingCount: row.confirmedBindingCount,
    canonicalMessageCount: row.canonicalMessageCount,
    createdAt: row.createdAt.toISOString()
  };

  return sourceBindingSummarySchema.parse(row.filename === null ? dto : { ...dto, filename: row.filename });
}

// Maps a PostgreSQL speaker binding row into the public binding DTO.
function mapSpeakerRoleBindingRow(row: SpeakerRoleBindingRow): SpeakerRoleBinding {
  const action = normalizeBindingAction(row.action, row.workspaceRoleProfileClass ?? null);
  const dto = {
    id: row.id,
    workspaceId: row.workspaceId,
    sourceDocumentId: row.sourceDocumentId,
    sourceSpeakerId: row.sourceSpeakerId,
    action,
    status: row.status,
    confirmedByUser: row.confirmedByUser,
    updatedAt: row.updatedAt.toISOString()
  };

  return speakerRoleBindingSchema.parse(
    row.workspaceRoleId === null || action === "other" ? dto : { ...dto, workspaceRoleId: row.workspaceRoleId }
  );
}

// Converts legacy binding action values into the public five-decision vocabulary.
function normalizeBindingAction(action: StoredBindingAction, profileClass: string | null): SpeakerBindingDecision {
  if (
    action === "bind_existing_target" ||
    action === "create_new_target" ||
    action === "bind_existing_context" ||
    action === "create_new_context" ||
    action === "other"
  ) {
    return action;
  }
  if (action === "unknown" || action === "ignore") {
    return "other";
  }
  if (profileClass === "target") {
    return action === "bind_existing" ? "bind_existing_target" : "create_new_target";
  }
  if (profileClass === "context") {
    return action === "bind_existing" ? "bind_existing_context" : "create_new_context";
  }

  return "other";
}

// Parses JSONB arrays from pg into a string array for role aliases.
function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

// Parses JSONB objects from pg into a record.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
