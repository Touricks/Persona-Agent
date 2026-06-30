// Repository for workspace role registry and per-source speaker binding persistence.
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import {
  speakerRoleBindingSchema,
  sourceBindingSummarySchema,
  sourceSpeakerSchema,
  workspaceRoleSchema,
  type SourceBindingSummary,
  type SourceRetentionPolicy,
  type SourceSpeaker,
  type SpeakerBindingDecision,
  type SpeakerBindingDecisionRequest,
  type SpeakerRoleBinding,
  type WorkspaceRole
} from "@persona-memory/contracts";

export type RoleRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "WORKSPACE_ROLE_NOT_FOUND"
  | "ROLE_PROFILE_CLASS_NOT_ALLOWED"
  | "SOURCE_NOT_FOUND"
  | "SOURCE_SPEAKER_NOT_FOUND"
  | "SOURCE_DELETE_NOT_ALLOWED"
  | "SOURCE_ALREADY_PROCESSED"
  | "BINDING_DECISION_INVALID"
  | "BINDING_EXISTING_ROLE_REQUIRED"
  | "BINDING_ROLE_CLASS_MISMATCH"
  | "BINDING_DISPLAY_NAME_REQUIRED"
  | "INVALID_BINDING_REQUEST";

export interface CreateWorkspaceRoleInput {
  workspaceId: string;
  displayName: string;
  note?: string;
  aliases?: string[];
  profileClass: WorkspaceRole["profileClass"];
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
  decisions: SpeakerBindingDecisionRequest[];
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

interface Queryable {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

interface WorkspaceRoleRow {
  id: string;
  workspaceId: string;
  displayName: string;
  note: string;
  aliases: unknown;
  profileClass: string;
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
    return insertWorkspaceRole(this.pool, input);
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
          created_at AS "createdAt",
          updated_at AS "updatedAt"`,
      [input.workspaceId, input.roleId, input.displayName ?? current.displayName, input.note ?? current.note]
    );

    return mapWorkspaceRoleRow(requiredFirstRow(result.rows, "workspace role update"));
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

  // Commits every source speaker decision for one source document in a single transaction.
  async commitSourceSpeakerBindings(input: CommitSourceSpeakerBindingsInput): Promise<CommitSourceSpeakerBindingsResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const sourceState = await readSourceBindingState(client, input.workspaceId, input.sourceDocumentId, true);
      if (isSourceProcessed(sourceState)) {
        throw new RoleRepositoryError("SOURCE_ALREADY_PROCESSED", `Source '${input.sourceDocumentId}' is already processed.`);
      }

      const sourceSpeakers = await listSourceSpeakerRowsForUpdate(client, input.workspaceId, input.sourceDocumentId);
      validateCompleteDecisionSet(input.decisions, sourceSpeakers);

      const bindings: SpeakerRoleBinding[] = [];
      const workspaceRoles: WorkspaceRole[] = [];
      for (const decision of input.decisions) {
        const resolvedRole = await resolveDecisionWorkspaceRole(client, input.workspaceId, decision);
        if (resolvedRole !== undefined) {
          workspaceRoles.push(resolvedRole);
        }
        const bindingInput: UpsertConfirmedBindingInput = {
          workspaceId: input.workspaceId,
          sourceDocumentId: input.sourceDocumentId,
          sourceSpeakerId: decision.sourceSpeakerId,
          action: decision.decision
        };
        if (resolvedRole !== undefined) {
          bindingInput.workspaceRoleId = resolvedRole.id;
        }
        bindings.push(await upsertConfirmedBinding(client, bindingInput));
      }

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
    `INSERT INTO workspace_roles (id, workspace_id, display_name, note, aliases, profile_class)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)
     RETURNING
       id,
       workspace_id AS "workspaceId",
       display_name AS "displayName",
       note,
       aliases,
       profile_class AS "profileClass",
       created_at AS "createdAt",
       updated_at AS "updatedAt"`,
    [
      input.roleId ?? prefixedId("role"),
      input.workspaceId,
      input.displayName.trim(),
      input.note ?? "",
      JSON.stringify(input.aliases ?? []),
      input.profileClass
    ]
  );

  return mapWorkspaceRoleRow(requiredFirstRow(result.rows, "workspace role insert"));
}

// Resolves or creates the workspace role affected by one binding decision.
async function resolveDecisionWorkspaceRole(
  client: PoolClient,
  workspaceId: string,
  decision: SpeakerBindingDecisionRequest
): Promise<WorkspaceRole | undefined> {
  if (decision.decision === "other") {
    return undefined;
  }

  if (decision.decision === "bind_existing_target" || decision.decision === "bind_existing_context") {
    const expectedClass = decision.decision === "bind_existing_target" ? "target" : "context";
    return getExistingBindingRole(client, workspaceId, decision.roleId, expectedClass);
  }

  const profileClass = decision.decision === "create_new_target" ? "target" : "context";
  assertDisplayName(decision.displayName, "create_new decisions require displayName.");

  return insertWorkspaceRole(client, {
    workspaceId,
    displayName: decision.displayName,
    note: decision.note ?? "",
    profileClass
  });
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

// Verifies the request contains exactly one decision for every source speaker.
function validateCompleteDecisionSet(decisions: readonly SpeakerBindingDecisionRequest[], sourceSpeakers: readonly SourceSpeakerRow[]): void {
  const speakerIds = new Set(sourceSpeakers.map((speaker) => speaker.id));
  const seenDecisionSpeakerIds = new Set<string>();
  for (const decision of decisions) {
    if (!speakerIds.has(decision.sourceSpeakerId)) {
      throw new RoleRepositoryError("SOURCE_SPEAKER_NOT_FOUND", `Source speaker '${decision.sourceSpeakerId}' was not found.`);
    }
    if (seenDecisionSpeakerIds.has(decision.sourceSpeakerId)) {
      throw new RoleRepositoryError("BINDING_DECISION_INVALID", `Source speaker '${decision.sourceSpeakerId}' has duplicate decisions.`);
    }
    seenDecisionSpeakerIds.add(decision.sourceSpeakerId);
  }

  for (const speakerId of speakerIds) {
    if (!seenDecisionSpeakerIds.has(speakerId)) {
      throw new RoleRepositoryError("BINDING_DECISION_INVALID", `Source speaker '${speakerId}' is missing a decision.`);
    }
  }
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
