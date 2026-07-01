// Repository for Persona Chat profile read tools that return string block wrappers.
import type { Pool, QueryResult, QueryResultRow } from "pg";
import {
  getRelationshipProfileBlockInputSchema,
  getRoleProfileBlockInputSchema,
  listWorkspaceRolesToolInputSchema,
  profileReadToolOutputSchema,
  searchTopicProfileBlockInputSchema,
  type GetRelationshipProfileBlockInput,
  type GetRoleProfileBlockInput,
  type ListWorkspaceRolesToolInput,
  type ProfileReadToolOutput,
  type RoleProfileBlockSection,
  type SearchTopicProfileBlockInput
} from "@persona-memory/contracts";

export type PersonaChatReadRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "WORKSPACE_ROLE_NOT_FOUND"
  | "PERSONA_HEAD_NOT_FOUND"
  | "PERSONA_COMMIT_NOT_FOUND"
  | "PROFILE_BLOCK_NOT_FOUND";

interface Queryable {
  query<Row extends QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
}

interface WorkspaceRoleReadRow {
  id: string;
  displayName: string;
  aliases: unknown;
  profileClass: "target" | "context" | "other";
}

interface PersonaHeadReadRow {
  activeCommitId: string | null;
}

interface PersonaCommitReadRow {
  id: string;
}

interface ProfileBlockReadRow {
  id: string;
  content: string;
}

export class PersonaChatReadRepositoryError extends Error {
  readonly code: PersonaChatReadRepositoryErrorCode;

  // Creates a typed profile-read repository error for API and DeepAgent mapping.
  constructor(code: PersonaChatReadRepositoryErrorCode, message: string) {
    super(message);
    this.name = "PersonaChatReadRepositoryError";
    this.code = code;
  }
}

export class PersonaChatReadRepository {
  private readonly pool: Pool;

  // Creates a Persona Chat read repository backed by a pg Pool.
  constructor(pool: Pool) {
    this.pool = pool;
  }

  // Lists workspace roles as a string block for role resolution tools.
  async listWorkspaceRoles(input: ListWorkspaceRolesToolInput): Promise<ProfileReadToolOutput> {
    const parsed = listWorkspaceRolesToolInputSchema.parse(input);
    await assertWorkspaceExists(this.pool, parsed.workspaceId);
    const roles = await listWorkspaceRoleRows(this.pool, parsed.workspaceId);

    return profileReadToolOutputSchema.parse({ profileBlock: formatWorkspaceRolesBlock(parsed.workspaceId, roles) });
  }

  // Reads a role-level profile section block from the active or selected commit.
  async getRoleProfileBlock(input: GetRoleProfileBlockInput): Promise<ProfileReadToolOutput> {
    const parsed = getRoleProfileBlockInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.roleId, parsed.personaCommitId);
    const profileBlock = await getRoleSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.section);

    return profileReadToolOutputSchema.parse({ profileBlock });
  }

  // Reads a target-owned relationship memory block for a counterpart role.
  async getRelationshipProfileBlock(input: GetRelationshipProfileBlockInput): Promise<ProfileReadToolOutput> {
    const parsed = getRelationshipProfileBlockInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.ownerRoleId, parsed.personaCommitId);
    const profileBlock = await getRelationshipSectionProfileBlock(
      this.pool,
      parsed.workspaceId,
      parsed.ownerRoleId,
      parsed.counterpartRoleId,
      commitId
    );

    return profileReadToolOutputSchema.parse({ profileBlock });
  }

  // Searches topic-memory blocks for a target role using active or selected commit scope.
  async searchTopicProfileBlock(input: SearchTopicProfileBlockInput): Promise<ProfileReadToolOutput> {
    const parsed = searchTopicProfileBlockInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.roleId, parsed.personaCommitId);
    const profileBlock = await searchTopicSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.topicHint);

    return profileReadToolOutputSchema.parse({ profileBlock });
  }
}

// Verifies the workspace exists before role listing.
async function assertWorkspaceExists(queryable: Queryable, workspaceId: string): Promise<void> {
  const result = await queryable.query<{ id: string }>("SELECT id FROM workspaces WHERE id = $1", [workspaceId]);
  if (result.rows[0] === undefined) {
    throw new PersonaChatReadRepositoryError("WORKSPACE_NOT_FOUND", `Workspace '${workspaceId}' was not found.`);
  }
}

// Lists roles in stable order for the role-resolution string block.
async function listWorkspaceRoleRows(queryable: Queryable, workspaceId: string): Promise<WorkspaceRoleReadRow[]> {
  const result = await queryable.query<WorkspaceRoleReadRow>(
    `SELECT
       id,
       display_name AS "displayName",
       aliases,
       profile_class AS "profileClass"
     FROM workspace_roles
     WHERE workspace_id = $1
     ORDER BY profile_class ASC, display_name ASC, id ASC`,
    [workspaceId]
  );

  return result.rows;
}

// Resolves an explicit commit id or the active head commit for the requested target role.
async function resolvePersonaCommitId(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string | undefined
): Promise<string> {
  await assertWorkspaceRoleExists(queryable, workspaceId, roleId);
  if (personaCommitId !== undefined) {
    await assertPersonaCommitExists(queryable, workspaceId, roleId, personaCommitId);
    return personaCommitId;
  }

  const result = await queryable.query<PersonaHeadReadRow>(
    `SELECT active_commit_id AS "activeCommitId"
     FROM persona_heads
     WHERE workspace_id = $1 AND target_role_id = $2`,
    [workspaceId, roleId]
  );
  const activeCommitId = result.rows[0]?.activeCommitId;
  if (activeCommitId === undefined || activeCommitId === null) {
    throw new PersonaChatReadRepositoryError("PERSONA_HEAD_NOT_FOUND", `Role '${roleId}' has no active PersonaHead.`);
  }

  return activeCommitId;
}

// Verifies a workspace role exists before resolving profile blocks.
async function assertWorkspaceRoleExists(queryable: Queryable, workspaceId: string, roleId: string): Promise<void> {
  const result = await queryable.query<{ id: string }>("SELECT id FROM workspace_roles WHERE workspace_id = $1 AND id = $2", [
    workspaceId,
    roleId
  ]);
  if (result.rows[0] === undefined) {
    throw new PersonaChatReadRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${roleId}' was not found.`);
  }
}

// Verifies an explicit commit belongs to the requested role scope.
async function assertPersonaCommitExists(queryable: Queryable, workspaceId: string, roleId: string, personaCommitId: string): Promise<void> {
  const result = await queryable.query<PersonaCommitReadRow>(
    `SELECT id
     FROM persona_version_commits
     WHERE workspace_id = $1 AND target_role_id = $2 AND id = $3`,
    [workspaceId, roleId, personaCommitId]
  );
  if (result.rows[0] === undefined) {
    throw new PersonaChatReadRepositoryError("PERSONA_COMMIT_NOT_FOUND", `Persona commit '${personaCommitId}' was not found.`);
  }
}

// Reads a role profile, dialogue style, or decision/action block.
async function getRoleSectionProfileBlock(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  section: RoleProfileBlockSection
): Promise<string> {
  const result = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE workspace_id = $1
       AND target_role_id = $2
       AND persona_commit_id = $3
       AND section = $4
     LIMIT 1`,
    [workspaceId, roleId, personaCommitId, section]
  );

  return requiredProfileBlock(result.rows, `Profile block '${section}' was not found.`);
}

// Reads a relationship-memory block by owner and counterpart role.
async function getRelationshipSectionProfileBlock(
  queryable: Queryable,
  workspaceId: string,
  ownerRoleId: string,
  counterpartRoleId: string,
  personaCommitId: string
): Promise<string> {
  const result = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE workspace_id = $1
       AND target_role_id = $2
       AND persona_commit_id = $3
       AND section = 'relationship_memory'
       AND counterpart_role_id = $4
     LIMIT 1`,
    [workspaceId, ownerRoleId, personaCommitId, counterpartRoleId]
  );

  return requiredProfileBlock(result.rows, `Relationship profile block for '${counterpartRoleId}' was not found.`);
}

// Searches topic-memory blocks by topic key or string block content.
async function searchTopicSectionProfileBlock(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  topicHint: string
): Promise<string> {
  const query = `%${topicHint}%`;
  const result = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE workspace_id = $1
       AND target_role_id = $2
       AND persona_commit_id = $3
       AND section = 'topic_memory'
       AND (topic_key ILIKE $4 OR content ILIKE $4)
     ORDER BY
       CASE WHEN lower(topic_key) = lower($5) THEN 0 ELSE 1 END,
       length(COALESCE(topic_key, '')) ASC,
       generated_at DESC
     LIMIT 1`,
    [workspaceId, roleId, personaCommitId, query, topicHint]
  );

  return requiredProfileBlock(result.rows, `Topic profile block for '${topicHint}' was not found.`);
}

// Returns the first string block or raises a typed missing-block error.
function requiredProfileBlock(rows: ProfileBlockReadRow[], message: string): string {
  const row = rows[0];
  if (row === undefined) {
    throw new PersonaChatReadRepositoryError("PROFILE_BLOCK_NOT_FOUND", message);
  }

  return includeProfileBlockId(row.id, row.content);
}

// Adds stable block id metadata inside the existing string ProfileBlock wrapper.
function includeProfileBlockId(blockId: string, content: string): string {
  if (content.includes(`blockId: ${blockId}`)) {
    return content;
  }
  if (content.startsWith("[ProfileBlock]\n")) {
    return content.replace("[ProfileBlock]\n", `[ProfileBlock]\nblockId: ${blockId}\n`);
  }

  return ["[ProfileBlock]", `blockId: ${blockId}`, "content:", content, "[/ProfileBlock]"].join("\n");
}

// Formats role registry data as a string block for role resolution.
function formatWorkspaceRolesBlock(workspaceId: string, roles: WorkspaceRoleReadRow[]): string {
  return [
    "[WorkspaceRoles]",
    `workspace: ${workspaceId}`,
    "roles:",
    ...roles.map((role) => formatWorkspaceRoleLine(role)),
    "[/WorkspaceRoles]"
  ].join("\n");
}

// Formats one role entry without exposing database rows as JSON.
function formatWorkspaceRoleLine(role: WorkspaceRoleReadRow): string {
  const aliases = parseStringArray(role.aliases);
  return `- roleId: ${role.id}; displayName: ${role.displayName}; profileClass: ${role.profileClass}; aliases: ${aliases.join(", ")}`;
}

// Parses JSONB aliases into clean string labels for role blocks.
function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}
