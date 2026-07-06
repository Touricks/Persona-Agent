// Repository for Profile Preview dashboard reads over active PersonaDocument versions.
import type { Pool, QueryResult, QueryResultRow } from "pg";
import {
  personaDocumentSchema,
  profilePreviewResponseSchema,
  type PersonaDocument,
  type ProfilePreviewCommitMetadata,
  type ProfilePreviewResponse,
  type ProfilePreviewVersionTimelineItem,
  type ProfilePreviewTargetRole
} from "@persona-memory/contracts";

export type ProfilePreviewRepositoryErrorCode = "WORKSPACE_NOT_FOUND";

export interface GetProfilePreviewInput {
  workspaceId: string;
  targetRoleId?: string;
  commitId?: string;
}

interface Queryable {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

interface ProfilePreviewTargetRoleRow {
  id: string;
  workspaceId: string;
  displayName: string;
  note: string;
  activeCommitId: string | null;
  activeCommitNumber: number | null;
  activeCommitCreatedAt: Date | null;
  activeDocumentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ProfilePreviewDocumentRow {
  personaDocumentId: string;
  workspaceId: string;
  targetRoleId: string;
  personaCommitId: string;
  commitNumber: number;
  parentCommitId: string | null;
  sourceManifestHash: string;
  profileDocumentHash: string;
  sourceManifest: unknown;
  profileChangeSummary: unknown;
  commitCreatedAt: Date;
  roleProfile: unknown;
  dialogueStyleProfile: unknown;
  decisionActionProfile: unknown;
  relationshipMemories: unknown;
  topicMemories: unknown;
}

interface ProfilePreviewVersionTimelineRow {
  personaCommitId: string;
  commitNumber: number;
  sourceManifest: unknown;
  profileChangeSummary: unknown;
  createdAt: Date;
}

interface RoleDisplayNameRow {
  id: string;
  displayName: string;
}

export class ProfilePreviewRepositoryError extends Error {
  readonly code: ProfilePreviewRepositoryErrorCode;

  // Creates a typed Profile Preview repository error for API mapping.
  constructor(code: ProfilePreviewRepositoryErrorCode, message: string) {
    super(message);
    this.name = "ProfilePreviewRepositoryError";
    this.code = code;
  }
}

export class ProfilePreviewRepository {
  private readonly pool: Pool;

  // Creates a Profile Preview repository over a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Reads the active or requested PersonaDocument dashboard state for one workspace.
  async getProfilePreview(input: GetProfilePreviewInput): Promise<ProfilePreviewResponse> {
    await assertWorkspaceExists(this.pool, input.workspaceId);
    const targetRoles = await listPreviewTargetRoles(this.pool, input.workspaceId);
    if (targetRoles.length === 0) {
      return profilePreviewResponseSchema.parse({
        workspaceId: input.workspaceId,
        targetRoles,
        emptyStateReason: "no_target_roles",
        roleDisplayNames: {}
      });
    }

    const selectedTargetRole = selectTargetRole(targetRoles, input.targetRoleId);
    if (selectedTargetRole === undefined) {
      return profilePreviewResponseSchema.parse({
        workspaceId: input.workspaceId,
        targetRoles,
        ...(input.targetRoleId === undefined ? {} : { selectedTargetRoleId: input.targetRoleId }),
        emptyStateReason: "target_not_found",
        roleDisplayNames: await listRoleDisplayNames(this.pool, input.workspaceId, targetRoles.map((role) => role.id))
      });
    }

    const commitId = resolvePreviewCommitId(selectedTargetRole, input.commitId);
    const versionTimeline = await listVersionTimeline(
      this.pool,
      input.workspaceId,
      selectedTargetRole.id,
      commitId,
      selectedTargetRole.activeCommitId
    );
    if (commitId === undefined) {
      return profilePreviewResponseSchema.parse({
        workspaceId: input.workspaceId,
        targetRoles,
        selectedTargetRoleId: selectedTargetRole.id,
        emptyStateReason: "target_has_no_active_persona_document",
        versionTimeline,
        roleDisplayNames: await listRoleDisplayNames(this.pool, input.workspaceId, targetRoles.map((role) => role.id))
      });
    }

    const documentRow = await getPreviewDocumentByCommit(this.pool, input.workspaceId, selectedTargetRole.id, commitId);
    if (documentRow === undefined) {
      return profilePreviewResponseSchema.parse({
        workspaceId: input.workspaceId,
        targetRoles,
        selectedTargetRoleId: selectedTargetRole.id,
        emptyStateReason: "commit_not_found",
        versionTimeline,
        roleDisplayNames: await listRoleDisplayNames(this.pool, input.workspaceId, targetRoles.map((role) => role.id))
      });
    }

    const personaDocument = sanitizePersonaDocumentForPreview(mapPersonaDocumentRow(documentRow));
    return profilePreviewResponseSchema.parse({
      workspaceId: input.workspaceId,
      targetRoles,
      selectedTargetRoleId: selectedTargetRole.id,
      activeCommit: mapCommitMetadataRow(documentRow),
      versionTimeline,
      personaDocument,
      roleDisplayNames: await listRoleDisplayNames(
        this.pool,
        input.workspaceId,
        idsForPreviewRoleNames(targetRoles, personaDocument)
      )
    });
  }
}

// Ensures the workspace exists before previewing profile state.
async function assertWorkspaceExists(queryable: Queryable, workspaceId: string): Promise<void> {
  const result = await queryable.query<{ id: string }>("SELECT id FROM workspaces WHERE id = $1", [workspaceId]);
  if (result.rows[0] === undefined) {
    throw new ProfilePreviewRepositoryError("WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
  }
}

// Lists target roles with active PersonaDocument availability metadata.
async function listPreviewTargetRoles(queryable: Queryable, workspaceId: string): Promise<ProfilePreviewTargetRole[]> {
  const result = await queryable.query<ProfilePreviewTargetRoleRow>(
    `SELECT
       wr.id,
       wr.workspace_id AS "workspaceId",
       wr.display_name AS "displayName",
       wr.note,
       ph.active_commit_id AS "activeCommitId",
       pvc.commit_number AS "activeCommitNumber",
       pvc.created_at AS "activeCommitCreatedAt",
       pd.id AS "activeDocumentId",
       wr.created_at AS "createdAt",
       wr.updated_at AS "updatedAt"
     FROM workspace_roles wr
     LEFT JOIN persona_heads ph
       ON ph.workspace_id = wr.workspace_id
      AND ph.target_role_id = wr.id
     LEFT JOIN persona_version_commits pvc
       ON pvc.workspace_id = wr.workspace_id
      AND pvc.target_role_id = wr.id
      AND pvc.id = ph.active_commit_id
     LEFT JOIN persona_documents pd
       ON pd.workspace_id = wr.workspace_id
      AND pd.target_role_id = wr.id
      AND pd.persona_commit_id = ph.active_commit_id
     WHERE wr.workspace_id = $1
       AND wr.profile_class = 'target'
     ORDER BY wr.created_at ASC, wr.display_name ASC`,
    [workspaceId]
  );

  return result.rows.map(mapPreviewTargetRoleRow);
}

// Selects an explicit target role or the most useful default target for preview.
function selectTargetRole(targetRoles: readonly ProfilePreviewTargetRole[], targetRoleId: string | undefined): ProfilePreviewTargetRole | undefined {
  if (targetRoleId !== undefined) {
    return targetRoles.find((role) => role.id === targetRoleId);
  }

  return targetRoles.find((role) => role.hasActivePersonaDocument) ?? targetRoles[0];
}

// Resolves active commit aliases while preserving historical commit support.
function resolvePreviewCommitId(targetRole: ProfilePreviewTargetRole, commitId: string | undefined): string | undefined {
  if (commitId !== undefined && commitId !== "active") {
    return commitId;
  }

  return targetRole.activeCommitId;
}

// Lists readable PersonaDocument versions for the selected target role.
async function listVersionTimeline(
  queryable: Queryable,
  workspaceId: string,
  targetRoleId: string,
  selectedCommitId: string | undefined,
  activeCommitId: string | undefined
): Promise<ProfilePreviewVersionTimelineItem[]> {
  const result = await queryable.query<ProfilePreviewVersionTimelineRow>(
    `SELECT
       pvc.id AS "personaCommitId",
       pvc.commit_number AS "commitNumber",
       pvc.source_manifest AS "sourceManifest",
       pvc.profile_change_summary AS "profileChangeSummary",
       pvc.created_at AS "createdAt"
     FROM persona_version_commits pvc
     JOIN persona_documents pd
       ON pd.workspace_id = pvc.workspace_id
      AND pd.target_role_id = pvc.target_role_id
      AND pd.persona_commit_id = pvc.id
     WHERE pvc.workspace_id = $1
       AND pvc.target_role_id = $2
     ORDER BY pvc.commit_number DESC, pvc.created_at DESC`,
    [workspaceId, targetRoleId]
  );

  return result.rows.map((row) => mapVersionTimelineRow(row, selectedCommitId, activeCommitId));
}

// Reads one commit-pinned PersonaDocument and its version metadata.
async function getPreviewDocumentByCommit(
  queryable: Queryable,
  workspaceId: string,
  targetRoleId: string,
  commitId: string
): Promise<ProfilePreviewDocumentRow | undefined> {
  const result = await queryable.query<ProfilePreviewDocumentRow>(
    `SELECT
       pd.id AS "personaDocumentId",
       pd.workspace_id AS "workspaceId",
       pd.target_role_id AS "targetRoleId",
       pd.persona_commit_id AS "personaCommitId",
       pvc.commit_number AS "commitNumber",
       pvc.parent_commit_id AS "parentCommitId",
       pvc.source_manifest_hash AS "sourceManifestHash",
       pvc.profile_document_hash AS "profileDocumentHash",
       pvc.source_manifest AS "sourceManifest",
       pvc.profile_change_summary AS "profileChangeSummary",
       pvc.created_at AS "commitCreatedAt",
       pd.role_profile AS "roleProfile",
       pd.dialogue_style_profile AS "dialogueStyleProfile",
       pd.decision_action_profile AS "decisionActionProfile",
       pd.relationship_memories AS "relationshipMemories",
       pd.topic_memories AS "topicMemories"
     FROM persona_version_commits pvc
     JOIN persona_documents pd
       ON pd.workspace_id = pvc.workspace_id
      AND pd.target_role_id = pvc.target_role_id
      AND pd.persona_commit_id = pvc.id
     WHERE pvc.workspace_id = $1
       AND pvc.target_role_id = $2
       AND pvc.id = $3`,
    [workspaceId, targetRoleId, commitId]
  );

  return result.rows[0];
}

// Lists display names for target owners and relationship counterparts shown by the dashboard.
async function listRoleDisplayNames(queryable: Queryable, workspaceId: string, roleIds: readonly string[]): Promise<Record<string, string>> {
  const uniqueRoleIds = [...new Set(roleIds)].sort();
  if (uniqueRoleIds.length === 0) {
    return {};
  }

  const result = await queryable.query<RoleDisplayNameRow>(
    `SELECT id, display_name AS "displayName"
     FROM workspace_roles
     WHERE workspace_id = $1 AND id = ANY($2::text[])
     ORDER BY display_name ASC, id ASC`,
    [workspaceId, uniqueRoleIds]
  );

  return Object.fromEntries(result.rows.map((row) => [row.id, row.displayName]));
}

// Builds the role-id set whose names are needed to render directed relationship memory.
function idsForPreviewRoleNames(targetRoles: readonly ProfilePreviewTargetRole[], document: PersonaDocument): string[] {
  return [
    ...targetRoles.map((role) => role.id),
    document.targetRoleId,
    ...document.relationshipMemories.map((memory) => memory.counterpartRoleId)
  ];
}

// Maps a target role row into the Profile Preview target selector contract.
function mapPreviewTargetRoleRow(row: ProfilePreviewTargetRoleRow): ProfilePreviewTargetRole {
  const hasActivePersonaDocument = row.activeDocumentId !== null && row.activeCommitId !== null && row.activeCommitNumber !== null;
  const role: ProfilePreviewTargetRole = {
    id: row.id,
    workspaceId: row.workspaceId,
    displayName: row.displayName,
    note: row.note,
    hasActivePersonaDocument,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
  if (hasActivePersonaDocument && row.activeCommitId !== null && row.activeCommitNumber !== null && row.activeCommitCreatedAt !== null) {
    role.activeCommitId = row.activeCommitId;
    role.activeCommitNumber = row.activeCommitNumber;
    role.activeCommitCreatedAt = row.activeCommitCreatedAt.toISOString();
  }

  return role;
}

// Maps one commit row into UI-safe version timeline metadata.
function mapVersionTimelineRow(
  row: ProfilePreviewVersionTimelineRow,
  selectedCommitId: string | undefined,
  activeCommitId: string | undefined
): ProfilePreviewVersionTimelineItem {
  const sourceManifest = asRecord(row.sourceManifest);
  const profileChangeSummary = asRecord(row.profileChangeSummary);
  const item: ProfilePreviewVersionTimelineItem = {
    personaCommitId: row.personaCommitId,
    commitNumber: row.commitNumber,
    createdAt: row.createdAt.toISOString(),
    isActive: activeCommitId === row.personaCommitId,
    isSelected: selectedCommitId === row.personaCommitId
  };
  const changedSections = stringArrayField(profileChangeSummary, "changedSections");
  if (changedSections.length > 0) {
    item.changedSections = changedSections;
  }
  const sourceDocumentCount = stringArrayField(sourceManifest, "sourceDocumentIds").length;
  if (sourceDocumentCount > 0) {
    item.sourceDocumentCount = sourceDocumentCount;
  }

  return item;
}

// Maps a document row into the five-domain PersonaDocument contract.
function mapPersonaDocumentRow(row: ProfilePreviewDocumentRow): PersonaDocument {
  return personaDocumentSchema.parse({
    workspaceId: row.workspaceId,
    targetRoleId: row.targetRoleId,
    personaCommitId: row.personaCommitId,
    roleProfile: row.roleProfile,
    dialogueStyleProfile: row.dialogueStyleProfile,
    decisionActionProfile: row.decisionActionProfile,
    relationshipMemories: row.relationshipMemories,
    topicMemories: row.topicMemories
  });
}

// Removes source quote-bearing optional fields before the dashboard API returns profile memory. For
// relationship memory this reaches inside every append-only entry so evidence-quote examples and fact
// source summaries never leak into Preview (roadmap: Preview 不含原始文档).
function sanitizePersonaDocumentForPreview(document: PersonaDocument): PersonaDocument {
  return personaDocumentSchema.parse({
    ...document,
    roleProfile: {
      summary: document.roleProfile.summary,
      identityFacts: document.roleProfile.identityFacts.map(stripFactSourceSummary),
      valuesAndMotivations: document.roleProfile.valuesAndMotivations.map(stripPatternExamples),
      preferencesAndBoundaries: document.roleProfile.preferencesAndBoundaries.map(stripPatternExamples)
    },
    dialogueStyleProfile: {
      summary: document.dialogueStyleProfile.summary,
      tonePatterns: document.dialogueStyleProfile.tonePatterns.map(stripPatternExamples),
      expressionPatterns: document.dialogueStyleProfile.expressionPatterns.map(stripPatternExamples),
      repairAndBoundaryPatterns: document.dialogueStyleProfile.repairAndBoundaryPatterns.map(stripPatternExamples)
    },
    decisionActionProfile: {
      currentSummary: document.decisionActionProfile.currentSummary,
      // Record subject/summary/content are merger-authored claim text (same nature as fact
      // statements) and stay visible; no raw source quotes live on decision records.
      records: document.decisionActionProfile.records.map((record) => ({
        entryId: record.entryId,
        importOrdinal: record.importOrdinal,
        sourceDocumentIds: record.sourceDocumentIds,
        subject: record.subject,
        summary: record.summary,
        content: record.content
      }))
    },
    relationshipMemories: document.relationshipMemories.map((memory) => ({
      counterpartRoleId: memory.counterpartRoleId,
      currentSummary: memory.currentSummary,
      entries: memory.entries.map((entry) => ({
        entryId: entry.entryId,
        importOrdinal: entry.importOrdinal,
        sourceDocumentIds: entry.sourceDocumentIds,
        summary: entry.summary,
        knownFactsAboutCounterpart: entry.knownFactsAboutCounterpart.map(stripFactSourceSummary),
        interactionPatterns: entry.interactionPatterns.map(stripPatternExamples),
        relationshipBoundaries: entry.relationshipBoundaries.map(stripPatternExamples),
        // ADR-019 B1: the view statement stays visible, but its verbatim evidence quotes are
        // redacted (Preview must never expose raw source text; messageId keeps traceability).
        ...(entry.perceivedCounterpartView === undefined
          ? {}
          : {
              perceivedCounterpartView: entry.perceivedCounterpartView.map((view) => ({
                viewId: view.viewId,
                statement: view.statement,
                evidenceRefs: view.evidenceRefs.map((evidence) => ({ messageId: evidence.messageId, quote: "[quote redacted for preview]" }))
              }))
            })
      }))
    })),
    topicMemories: document.topicMemories.map((memory) => ({
      topicKey: memory.topicKey,
      normalizedTopic: memory.normalizedTopic,
      currentSummary: memory.currentSummary,
      entries: memory.entries.map((entry) => ({
        entryId: entry.entryId,
        importOrdinal: entry.importOrdinal,
        sourceDocumentIds: entry.sourceDocumentIds,
        summary: entry.summary,
        stanceOrPreference: entry.stanceOrPreference.map(stripPatternExamples),
        ongoingThreads: entry.ongoingThreads.map(stripPatternExamples)
      }))
    }))
  });
}

// Drops the optional source summary that may contain raw evidence quote text.
function stripFactSourceSummary(fact: { factId: string; sourceSummary?: string | undefined; statement: string }): { factId: string; statement: string } {
  return {
    factId: fact.factId,
    statement: fact.statement
  };
}

// Drops optional examples that may contain raw evidence quote text while keeping limits.
function stripPatternExamples(pattern: {
  examples?: string[] | undefined;
  limits?: string[] | undefined;
  patternId: string;
  summary: string;
}): { limits?: string[]; patternId: string; summary: string } {
  const sanitized = {
    patternId: pattern.patternId,
    summary: pattern.summary
  };

  return pattern.limits === undefined ? sanitized : { ...sanitized, limits: pattern.limits };
}

// Maps commit metadata without exposing provider traces or raw source text.
function mapCommitMetadataRow(row: ProfilePreviewDocumentRow): ProfilePreviewCommitMetadata {
  const sourceManifest = asRecord(row.sourceManifest);
  const profileChangeSummary = asRecord(row.profileChangeSummary);
  const metadata: ProfilePreviewCommitMetadata = {
    personaDocumentId: row.personaDocumentId,
    personaCommitId: row.personaCommitId,
    commitNumber: row.commitNumber,
    createdAt: row.commitCreatedAt.toISOString(),
    sourceManifestHash: row.sourceManifestHash,
    profileDocumentHash: row.profileDocumentHash
  };
  if (row.parentCommitId !== null) {
    metadata.parentCommitId = row.parentCommitId;
  }
  const profileBuildRunId = stringField(profileChangeSummary, "profileBuildRunId") ?? stringField(sourceManifest, "profileBuildRunId");
  if (profileBuildRunId !== undefined) {
    metadata.lastProfileBuildRunId = profileBuildRunId;
  }
  const changedSections = stringArrayField(profileChangeSummary, "changedSections");
  if (changedSections.length > 0) {
    metadata.changedSections = changedSections;
  }
  const sourceDocumentCount = stringArrayField(sourceManifest, "sourceDocumentIds").length;
  if (sourceDocumentCount > 0) {
    metadata.sourceDocumentCount = sourceDocumentCount;
  }

  return metadata;
}

// Safely treats JSONB values as records when extracting metadata.
function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

// Reads one string field from an unknown JSON record.
function stringField(record: Record<string, unknown>, field: string): string | undefined {
  const value = record[field];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

// Reads one string-array field from an unknown JSON record.
function stringArrayField(record: Record<string, unknown>, field: string): string[] {
  const value = record[field];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];
}
