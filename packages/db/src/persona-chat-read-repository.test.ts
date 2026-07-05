// Persona Chat profile read repository tests for string block outputs and active-head lookup.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { PersonaChatReadRepository, PersonaChatReadRepositoryError } from "./persona-chat-read-repository";

const migrationSql = readFileSync(resolveMigrationPath(), "utf8");
const databaseUrl = process.env.DATABASE_URL ?? "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const testSchema = `persona_chat_read_${randomUUID().replaceAll("-", "_")}`;
const bootstrapClient = new Client({ connectionString: databaseUrl });
const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${testSchema}` });
const repository = new PersonaChatReadRepository(pool);

interface ProfileReadFixture {
  workspaceId: string;
  targetRoleId: string;
  contextRoleId: string;
  otherRoleId: string;
  activeCommitId: string;
  previousCommitId: string;
}

interface ChatHistoryFixture {
  workspaceId: string;
  sessionId: string;
  cursorMessageId: string;
  paginationCursorMessageId: string;
  crossWorkspaceId: string;
  crossSessionId: string;
  crossSessionMessageId: string;
}

// Opens an isolated schema for Persona Chat read repository integration tests.
beforeAll(async () => {
  await bootstrapClient.connect();
  await bootstrapClient.query(`CREATE SCHEMA ${testSchema}`);
  await bootstrapClient.query(`SET search_path TO ${testSchema}`);
  await bootstrapClient.query(migrationSql);
});

// Closes the pool and removes the isolated schema.
afterAll(async () => {
  await pool.end();
  await bootstrapClient.query(`DROP SCHEMA IF EXISTS ${testSchema} CASCADE`);
  await bootstrapClient.end();
});

// Resolves migration SQL whether tests run from repo root or package root.
function resolveMigrationPath(): string {
  const packageRootPath = join(process.cwd(), "migrations/0000_persona_memory_v10.sql");
  if (existsSync(packageRootPath)) {
    return packageRootPath;
  }

  return join(process.cwd(), "packages/db/migrations/0000_persona_memory_v10.sql");
}

// Verifies role listing and role-section tools return string blocks only.
async function expectRoleAndSectionReadToolsReturnStringBlocks(): Promise<void> {
  const fixture = await createProfileReadFixture();
  const roles = await repository.listWorkspaceRoles({ workspaceId: fixture.workspaceId });
  const roleBlock = await repository.getRoleProfileBlock({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    section: "role_profile"
  });
  const previousRoleBlock = await repository.getRoleProfileBlock({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    personaCommitId: fixture.previousCommitId,
    section: "role_profile"
  });

  expect(roles.profileBlock).toContain("[WorkspaceRoles]");
  expect(roles.profileBlock).toContain(`roleId: ${fixture.targetRoleId}`);
  expect(roles.profileBlock).toContain("profileClass: target");
  expect(roleBlock.profileBlock).toContain("[ProfileBlock]");
  expect(roleBlock.profileBlock).toContain(`commit: ${fixture.activeCommitId}`);
  expect(roleBlock.profileBlock).toContain("Active role summary.");
  expect(roleBlock.profileBlock).not.toContain("personaDocument");
  expect(previousRoleBlock.profileBlock).toContain(`commit: ${fixture.previousCommitId}`);
  expect(previousRoleBlock.profileBlock).toContain("Previous role summary.");
}

// Verifies relationship and topic tools read derived profile blocks and fail explicitly when absent.
async function expectRelationshipAndTopicReadToolsUseProfileBlocks(): Promise<void> {
  const fixture = await createProfileReadFixture();
  const relationship = await repository.getRelationshipProfileBlock({
    workspaceId: fixture.workspaceId,
    ownerRoleId: fixture.targetRoleId,
    counterpartRoleId: fixture.contextRoleId
  });
  const topic = await repository.searchTopicProfileBlock({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    topicHint: "planning"
  });

  expect(relationship.profileBlock).toContain("section: relationship_memory");
  expect(relationship.profileBlock).toContain(`${fixture.targetRoleId} -> ${fixture.contextRoleId}`);
  expect(topic.profileBlock).toContain("section: topic_memory");
  expect(topic.profileBlock).toContain("planning");
  await expect(
    repository.getRelationshipProfileBlock({
      workspaceId: fixture.workspaceId,
      ownerRoleId: fixture.targetRoleId,
      counterpartRoleId: fixture.otherRoleId
    })
  ).rejects.toMatchObject({ code: "PROFILE_BLOCK_NOT_FOUND" } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Verifies role sections and topic searches with no rows raise the typed PROFILE_SECTION_EMPTY
// empty read, while a genuinely missing relationship block keeps PROFILE_BLOCK_NOT_FOUND. This is
// the typed distinction the B2 chat fail-soft narrowing relies on (empty domain vs read failure).
async function expectEmptySectionsRaiseTypedEmptyReads(): Promise<void> {
  const fixture = await createProfileReadFixture();

  // The previous commit only stored role_profile, so its dialogue_style section has no rows.
  await expect(
    repository.getRoleProfileBlock({
      workspaceId: fixture.workspaceId,
      roleId: fixture.targetRoleId,
      personaCommitId: fixture.previousCommitId,
      section: "dialogue_style"
    })
  ).rejects.toMatchObject({ code: "PROFILE_SECTION_EMPTY" } satisfies Partial<PersonaChatReadRepositoryError>);

  // A topic hint with no matching topic_memory rows is a common empty read, not a failure.
  await expect(
    repository.searchTopicProfileBlock({
      workspaceId: fixture.workspaceId,
      roleId: fixture.targetRoleId,
      topicHint: "no_such_topic_zzz"
    })
  ).rejects.toMatchObject({ code: "PROFILE_SECTION_EMPTY" } satisfies Partial<PersonaChatReadRepositoryError>);

  // A missing relationship block remains a distinct PROFILE_BLOCK_NOT_FOUND result.
  await expect(
    repository.getRelationshipProfileBlock({
      workspaceId: fixture.workspaceId,
      ownerRoleId: fixture.targetRoleId,
      counterpartRoleId: fixture.otherRoleId
    })
  ).rejects.toMatchObject({ code: "PROFILE_BLOCK_NOT_FOUND" } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Verifies history reads page older messages before the direct-window boundary without mutating chat state.
async function expectChatHistoryReadToolPagesOlderMessagesReadOnly(): Promise<void> {
  const fixture = await createChatHistoryFixture();
  const beforeCounts = await countChatHistoryStateRows();
  const firstPage = await repository.getChatHistoryBlock({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    beforeMessageId: fixture.cursorMessageId,
    limit: 3
  });
  const secondPage = await repository.getChatHistoryBlock({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    beforeMessageId: fixture.paginationCursorMessageId,
    limit: 2
  });
  const afterCounts = await countChatHistoryStateRows();

  expect(firstPage.profileBlock).toContain("[HistoryBlock]");
  expect(firstPage.profileBlock).toContain("order: newest_first");
  expect(firstPage.profileBlock).toContain(`beforeMessageId: ${fixture.cursorMessageId}`);
  expect(firstPage.profileBlock).toContain("History message 05");
  expect(firstPage.profileBlock).toContain("History message 04");
  expect(firstPage.profileBlock).toContain("History message 03");
  expect(firstPage.profileBlock).not.toContain("History message 06");
  expect(firstPage.profileBlock).not.toContain("History message 25");
  expect(firstPage.profileBlock.indexOf("History message 05")).toBeLessThan(firstPage.profileBlock.indexOf("History message 04"));
  expect(firstPage.profileBlock.indexOf("History message 04")).toBeLessThan(firstPage.profileBlock.indexOf("History message 03"));
  expect(secondPage.profileBlock).toContain("History message 02");
  expect(secondPage.profileBlock).toContain("History message 01");
  expect(secondPage.profileBlock).not.toContain("History message 03");
  expect(afterCounts).toEqual(beforeCounts);
}

// Verifies history reads reject cross-workspace sessions and cross-session cursors with typed errors.
async function expectChatHistoryReadToolRejectsScopeViolations(): Promise<void> {
  const fixture = await createChatHistoryFixture();

  await expect(
    repository.getChatHistoryBlock({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.crossSessionId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
  await expect(
    repository.getChatHistoryBlock({
      workspaceId: fixture.crossWorkspaceId,
      sessionId: fixture.sessionId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
  await expect(
    repository.getChatHistoryBlock({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      beforeMessageId: fixture.crossSessionMessageId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Creates workspace, roles, commits, active head, and derived profile blocks for read tests.
async function createProfileReadFixture(): Promise<ProfileReadFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_chat_${suffix}`;
  const targetRoleId = `role_target_${suffix}`;
  const contextRoleId = `role_context_${suffix}`;
  const otherRoleId = `role_other_${suffix}`;
  const previousCommitId = `commit_previous_${suffix}`;
  const activeCommitId = `commit_active_${suffix}`;

  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, "Chat Read Workspace"]);
  await insertWorkspaceRole(workspaceId, targetRoleId, "Target", ["Speaker A"], "target");
  await insertWorkspaceRole(workspaceId, contextRoleId, "Context", ["Speaker B"], "context");
  await insertWorkspaceRole(workspaceId, otherRoleId, "Other", ["Speaker C"], "other");
  await insertPersonaCommit(workspaceId, targetRoleId, previousCommitId, 1, null, "previous_hash");
  await insertPersonaCommit(workspaceId, targetRoleId, activeCommitId, 2, previousCommitId, "active_hash");
  await pool.query("INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id) VALUES ($1, $2, $3)", [
    workspaceId,
    targetRoleId,
    activeCommitId
  ]);
  await insertProfileBlock(workspaceId, targetRoleId, previousCommitId, "role_profile", "Previous role summary.");
  await insertProfileBlock(workspaceId, targetRoleId, activeCommitId, "role_profile", "Active role summary.");
  await insertProfileBlock(workspaceId, targetRoleId, activeCommitId, "dialogue_style", "Active dialogue summary.");
  await insertProfileBlock(workspaceId, targetRoleId, activeCommitId, "decision_action", "Active decision summary.");
  await insertProfileBlock(
    workspaceId,
    targetRoleId,
    activeCommitId,
    "relationship_memory",
    "Relationship planning summary.",
    contextRoleId
  );
  await insertProfileBlock(workspaceId, targetRoleId, activeCommitId, "topic_memory", "Topic planning summary.", undefined, "planning");

  return { workspaceId, targetRoleId, contextRoleId, otherRoleId, activeCommitId, previousCommitId };
}

// Creates a 25-message chat history fixture plus a separate workspace/session for scope checks.
async function createChatHistoryFixture(): Promise<ChatHistoryFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_history_${suffix}`;
  const targetRoleId = `role_history_${suffix}`;
  const agentId = `agent_history_${suffix}`;
  const sessionId = `session_history_${suffix}`;
  const crossWorkspaceId = `workspace_history_cross_${suffix}`;
  const crossTargetRoleId = `role_history_cross_${suffix}`;
  const crossAgentId = `agent_history_cross_${suffix}`;
  const crossSessionId = `session_history_cross_${suffix}`;
  const crossSessionMessageId = `history_msg_cross_${suffix}`;

  await createChatSessionFixtureRows(workspaceId, targetRoleId, agentId, sessionId);
  await createChatSessionFixtureRows(crossWorkspaceId, crossTargetRoleId, crossAgentId, crossSessionId);
  for (let index = 1; index <= 25; index += 1) {
    await insertChatHistoryMessage(workspaceId, sessionId, `history_msg_${suffix}_${formatHistoryIndex(index)}`, index);
  }
  await insertChatHistoryMessage(crossWorkspaceId, crossSessionId, crossSessionMessageId, 1);

  return {
    workspaceId,
    sessionId,
    cursorMessageId: `history_msg_${suffix}_06`,
    paginationCursorMessageId: `history_msg_${suffix}_03`,
    crossWorkspaceId,
    crossSessionId,
    crossSessionMessageId
  };
}

// Inserts the workspace, role, agent, and session rows needed by chat history tests.
async function createChatSessionFixtureRows(workspaceId: string, roleId: string, agentId: string, sessionId: string): Promise<void> {
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, "Chat History Workspace"]);
  await insertWorkspaceRole(workspaceId, roleId, "Target", ["Speaker H"], "target");
  await pool.query("INSERT INTO persona_agents (id, workspace_id, target_role_id, display_name, status) VALUES ($1, $2, $3, $4, 'active')", [
    agentId,
    workspaceId,
    roleId,
    "History Agent"
  ]);
  await pool.query(
    "INSERT INTO persona_chat_sessions (id, workspace_id, persona_agent_id, target_role_id, status, title) VALUES ($1, $2, $3, $4, 'active', $5)",
    [sessionId, workspaceId, agentId, roleId, "History Session"]
  );
}

// Inserts one deterministic chat message row for history pagination tests.
async function insertChatHistoryMessage(workspaceId: string, sessionId: string, messageId: string, index: number): Promise<void> {
  const createdAt = new Date(Date.UTC(2026, 0, 1, 0, index, 0)).toISOString();
  const sender = index % 2 === 0 ? "persona_agent" : "user";
  await pool.query(
    "INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, text, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [messageId, workspaceId, sessionId, sender, `History message ${formatHistoryIndex(index)}`, createdAt]
  );
}

// Formats chat history indexes so lexicographic ids and visible text stay aligned.
function formatHistoryIndex(index: number): string {
  return index.toString().padStart(2, "0");
}

// Counts rows that must remain unchanged by read-only history tools.
async function countChatHistoryStateRows(): Promise<Record<string, number>> {
  const result = await pool.query<Record<string, number>>(
    `SELECT
       (SELECT count(*)::int FROM persona_chat_sessions) AS "chatSessions",
       (SELECT count(*)::int FROM persona_chat_messages) AS "chatMessages",
       (SELECT count(*)::int FROM persona_chat_tool_calls) AS "chatToolCalls",
       (SELECT count(*)::int FROM persona_chat_traces) AS "chatTraces"`
  );

  return result.rows[0] ?? { chatSessions: 0, chatMessages: 0, chatToolCalls: 0, chatTraces: 0 };
}

// Inserts one workspace role fixture row.
async function insertWorkspaceRole(
  workspaceId: string,
  roleId: string,
  displayName: string,
  aliases: string[],
  profileClass: "target" | "context" | "other"
): Promise<void> {
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, $2, $3, $4::jsonb, $5)",
    [roleId, workspaceId, displayName, JSON.stringify(aliases), profileClass]
  );
}

// Inserts one persona version commit fixture row.
async function insertPersonaCommit(
  workspaceId: string,
  targetRoleId: string,
  commitId: string,
  commitNumber: number,
  parentCommitId: string | null,
  hashSuffix: string
): Promise<void> {
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, parent_commit_id, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, $2, $3, $4, $5, 'conversation_profile_merge', $6, $7)`,
    [commitId, workspaceId, targetRoleId, commitNumber, parentCommitId, `source_${hashSuffix}`, `document_${hashSuffix}`]
  );
}

// Inserts one derived string profile block fixture row.
async function insertProfileBlock(
  workspaceId: string,
  targetRoleId: string,
  personaCommitId: string,
  section: "role_profile" | "dialogue_style" | "decision_action" | "relationship_memory" | "topic_memory",
  summary: string,
  counterpartRoleId?: string,
  topicKey?: string
): Promise<void> {
  await pool.query(
    `INSERT INTO persona_profile_blocks
       (id, workspace_id, target_role_id, persona_commit_id, section, counterpart_role_id, topic_key, content, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      `profile_block_${randomUUID()}`,
      workspaceId,
      targetRoleId,
      personaCommitId,
      section,
      counterpartRoleId ?? null,
      topicKey ?? null,
      formatProfileBlock(workspaceId, targetRoleId, personaCommitId, section, summary, counterpartRoleId),
      `hash_${randomUUID()}`
    ]
  );
}

// Formats a profile block fixture in the model-facing string wrapper.
function formatProfileBlock(
  workspaceId: string,
  targetRoleId: string,
  personaCommitId: string,
  section: string,
  summary: string,
  counterpartRoleId?: string
): string {
  return [
    "[ProfileBlock]",
    `workspace: ${workspaceId}`,
    `role: ${targetRoleId}`,
    `commit: ${personaCommitId}`,
    `section: ${section}`,
    ...(counterpartRoleId === undefined ? [] : [`scope: ${targetRoleId} -> ${counterpartRoleId}`]),
    "content:",
    `- ${summary}`,
    "[/ProfileBlock]"
  ].join("\n");
}

test("profile read tools return role and section string blocks", expectRoleAndSectionReadToolsReturnStringBlocks);
test("profile read tools return relationship and topic string blocks", expectRelationshipAndTopicReadToolsUseProfileBlocks);
test("profile read tools raise typed empty-section reads for empty role and topic sections", expectEmptySectionsRaiseTypedEmptyReads);
test("chat history read tool pages older messages without writing", expectChatHistoryReadToolPagesOlderMessagesReadOnly);
test("chat history read tool rejects cross-scope reads", expectChatHistoryReadToolRejectsScopeViolations);
