// Persona Chat profile read repository tests for string block outputs and active-head lookup.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { personaDocumentVersion } from "@persona-memory/contracts";
import { PersonaChatReadRepository, PersonaChatReadRepositoryError, type PersonaMemoryRagSearcher } from "./persona-chat-read-repository";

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
  targetRoleId: string;
  otherRoleId: string;
  sessionId: string;
  cursorMessageId: string;
  paginationCursorMessageId: string;
  crossWorkspaceId: string;
  crossSessionId: string;
  crossSessionMessageId: string;
}

interface HistorySessionsFixture {
  workspaceId: string;
  targetRoleId: string;
  currentSessionId: string;
  otherSessionId: string;
  deletedSessionId: string;
  emptyRoleId: string;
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

// Verifies relationship search resolves by counterpart and degrades to a query match, topic search
// resolves by topicKey and query, and both surface empty sections as PROFILE_SECTION_EMPTY.
async function expectRelationshipAndTopicSearchToolsUseProfileBlocks(): Promise<void> {
  const fixture = await createProfileReadFixture();
  const relationshipByCounterpart = await repository.searchRelationshipMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    counterpartRoleId: fixture.contextRoleId,
    query: "who is the context role"
  });
  const relationshipByQuery = await repository.searchRelationshipMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    query: "planning"
  });
  const topicByKey = await repository.searchTopicMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    topicKey: "planning",
    query: "concrete plans"
  });
  const topicByQuery = await repository.searchTopicMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    query: "planning"
  });

  expect(relationshipByCounterpart.profileBlock).toContain("section: relationship_memory");
  expect(relationshipByCounterpart.profileBlock).toContain(`${fixture.targetRoleId} -> ${fixture.contextRoleId}`);
  expect(relationshipByQuery.profileBlock).toContain("section: relationship_memory");
  expect(relationshipByQuery.profileBlock).toContain(`${fixture.targetRoleId} -> ${fixture.contextRoleId}`);
  expect(topicByKey.profileBlock).toContain("section: topic_memory");
  expect(topicByKey.profileBlock).toContain("planning");
  expect(topicByQuery.profileBlock).toContain("section: topic_memory");
  expect(topicByQuery.profileBlock).toContain("planning");

  // Relationship search for a counterpart with no stored block degrades soft as PROFILE_SECTION_EMPTY
  // (ADR-017 v2 unified the old PROFILE_BLOCK_NOT_FOUND onto the degradable empty-section domain).
  await expect(
    repository.searchRelationshipMemory({
      workspaceId: fixture.workspaceId,
      roleId: fixture.targetRoleId,
      counterpartRoleId: fixture.otherRoleId,
      query: "anything"
    })
  ).rejects.toMatchObject({ code: "PROFILE_SECTION_EMPTY" } satisfies Partial<PersonaChatReadRepositoryError>);
  await expect(
    repository.searchTopicMemory({
      workspaceId: fixture.workspaceId,
      roleId: fixture.targetRoleId,
      query: "no_such_topic_zzz"
    })
  ).rejects.toMatchObject({ code: "PROFILE_SECTION_EMPTY" } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Verifies decision search returns the newest-tail multi-record block when the filter matches nothing,
// filters to one record by subject, and surfaces a section with no decision rows as PROFILE_SECTION_EMPTY.
async function expectDecisionSearchReturnsPerRecordBlocks(): Promise<void> {
  const fixture = await createProfileReadFixture();
  const tail = await repository.searchDecisionMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    query: "zzz_no_decision_match"
  });
  const bySubject = await repository.searchDecisionMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    subject: "Escalation",
    query: "anything"
  });

  // Newest-tail: both records returned, newest importOrdinal first (topic_key DESC), each in its own
  // [ProfileBlock] wrapper joined into one string.
  expect(tail.profileBlock).toContain("情境「Escalation」");
  expect(tail.profileBlock).toContain("情境「Planning」");
  expect(tail.profileBlock.indexOf("Escalation")).toBeLessThan(tail.profileBlock.indexOf("Planning"));
  expect((tail.profileBlock.match(/\[ProfileBlock\]/g) ?? []).length).toBe(2);
  expect(tail.profileBlock).toContain("section: decision_action");
  // Subject filter narrows to the single matching record.
  expect(bySubject.profileBlock).toContain("情境「Escalation」");
  expect(bySubject.profileBlock).not.toContain("情境「Planning」");

  await expect(
    repository.searchDecisionMemory({
      workspaceId: fixture.workspaceId,
      roleId: fixture.targetRoleId,
      personaCommitId: fixture.previousCommitId,
      query: "anything"
    })
  ).rejects.toMatchObject({ code: "PROFILE_SECTION_EMPTY" } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Verifies the memory index card derives the three lists from persona_documents jsonb, joins counterpart
// display names, orders decisions by importOrdinal DESC, and raises PERSONA_COMMIT_NOT_FOUND when absent.
async function expectMemoryIndexReturnsThreeLists(): Promise<void> {
  const fixture = await createProfileReadFixture();
  const index = await repository.readMemoryIndex(fixture.workspaceId, fixture.targetRoleId, fixture.activeCommitId);

  expect(index.relationships).toEqual([
    { counterpartRoleId: fixture.contextRoleId, counterpartDisplayName: "Context", currentSummary: "Coordinates with context role." }
  ]);
  expect(index.topics).toEqual([{ topicKey: "planning", currentSummary: "Cares about concrete plans." }]);
  expect(index.decisions.map((decision) => decision.importOrdinal)).toEqual([2, 1]);
  expect(index.decisions[0]).toMatchObject({ subject: "Escalation", importOrdinal: 2 });
  expect(index.decisions[1]).toMatchObject({ subject: "Planning", importOrdinal: 1 });

  await expect(repository.readMemoryIndex(fixture.workspaceId, fixture.targetRoleId, fixture.previousCommitId)).rejects.toMatchObject({
    code: "PERSONA_COMMIT_NOT_FOUND"
  } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Verifies role sections with no rows raise the typed PROFILE_SECTION_EMPTY empty read. This is the typed
// distinction the B2 chat fail-soft narrowing relies on (empty domain vs read failure).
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
}

// Verifies listHistorySessions lists prior session headers, excludes the current and deleted sessions,
// and renders a zero-session block as a normal answer rather than an error.
async function expectListHistorySessionsExcludesCurrentAndEmptyBlock(): Promise<void> {
  const fixture = await createHistorySessionsFixture();
  const listed = await repository.listHistorySessions({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.targetRoleId,
    excludeSessionId: fixture.currentSessionId
  });
  const empty = await repository.listHistorySessions({
    workspaceId: fixture.workspaceId,
    targetRoleId: fixture.emptyRoleId
  });

  expect(listed.profileBlock).toContain("[HistorySessions]");
  expect(listed.profileBlock).toContain(`blockId: history_sessions:${fixture.targetRoleId}`);
  expect(listed.profileBlock).toContain(`targetRole: ${fixture.targetRoleId} (Target)`);
  expect(listed.profileBlock).toContain(`sessionId: ${fixture.otherSessionId}`);
  expect(listed.profileBlock).toContain("title: (untitled)");
  expect(listed.profileBlock).toContain("messageCount: 2");
  expect(listed.profileBlock).not.toContain(`sessionId: ${fixture.currentSessionId}`);
  expect(listed.profileBlock).not.toContain(`sessionId: ${fixture.deletedSessionId}`);
  // E5: the imported session carries its summary line; ordinary sessions render WITHOUT one
  // (negative space — summaries appear only on explicit import/沉淀).
  expect(listed.profileBlock).toContain("summary: 上次两人聊到旅途见闻，约好下次继续。");
  const ordinaryLine = listed.profileBlock.split("\n").find((line) => line.includes(`sessionId: ${fixture.otherSessionId};`));
  expect(ordinaryLine).toBeDefined();
  expect(ordinaryLine).not.toContain("summary:");
  expect(empty.profileBlock).toContain("[HistorySessions]");
  expect(empty.profileBlock).toContain("sessions: none");
}

// Verifies history reads page older messages before the direct-window boundary without mutating chat state.
async function expectChatHistoryReadToolPagesOlderMessagesReadOnly(): Promise<void> {
  const fixture = await createChatHistoryFixture();
  const beforeCounts = await countChatHistoryStateRows();
  const firstPage = await repository.getHistoryMessages({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    targetRoleId: fixture.targetRoleId,
    beforeMessageId: fixture.cursorMessageId,
    limit: 3
  });
  const secondPage = await repository.getHistoryMessages({
    workspaceId: fixture.workspaceId,
    sessionId: fixture.sessionId,
    targetRoleId: fixture.targetRoleId,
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

// Verifies history reads reject cross-workspace sessions, cross-session cursors, and sessions belonging
// to another target role with typed CHAT_HISTORY_SCOPE_VIOLATION errors.
async function expectChatHistoryReadToolRejectsScopeViolations(): Promise<void> {
  const fixture = await createChatHistoryFixture();

  await expect(
    repository.getHistoryMessages({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.crossSessionId,
      targetRoleId: fixture.targetRoleId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
  await expect(
    repository.getHistoryMessages({
      workspaceId: fixture.crossWorkspaceId,
      sessionId: fixture.sessionId,
      targetRoleId: fixture.targetRoleId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
  await expect(
    repository.getHistoryMessages({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      targetRoleId: fixture.targetRoleId,
      beforeMessageId: fixture.crossSessionMessageId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
  // Scope check: the session is valid in the workspace but owned by another target role.
  await expect(
    repository.getHistoryMessages({
      workspaceId: fixture.workspaceId,
      sessionId: fixture.sessionId,
      targetRoleId: fixture.otherRoleId,
      limit: 1
    })
  ).rejects.toMatchObject({ code: "CHAT_HISTORY_SCOPE_VIOLATION" } satisfies Partial<PersonaChatReadRepositoryError>);
}

// Creates workspace, roles, commits, active head, derived profile blocks, and an active PersonaDocument
// (v12 shape) for profile and memory-index read tests.
// Verifies the ADR-018/E4 RAG branch: an injected searcher (port stub — the real implementation
// wraps the external embedding endpoint + qdrant, both true infrastructure boundaries) routes the
// query to hit locators and stamps retrievalMeta; failures and zero hits degrade to the E3 branch
// with a fallbackReason; and WITHOUT a searcher the output carries no retrievalMeta at all
// (PERSONA_CHAT_RAG=off byte-identity).
async function expectRagBranchRoutesByHitLocatorsAndDegrades(): Promise<void> {
  const fixture = await createProfileReadFixture();
  const searcher: PersonaMemoryRagSearcher = {
    async search(input) {
      if (input.blockKind === "relationship_entry") {
        return {
          embeddingEndpointId: "endpoint_rag_test",
          hits: [{ refId: `rel:${fixture.contextRoleId}:entry_1`, score: 0.91, counterpartRoleId: fixture.contextRoleId }]
        };
      }
      if (input.blockKind === "topic_entry") {
        return { embeddingEndpointId: "endpoint_rag_test", hits: [{ refId: "topic:planning:entry_1", score: 0.88, topicKey: "planning" }] };
      }
      return {
        embeddingEndpointId: "endpoint_rag_test",
        hits: [{ refId: "decision:decision_record_2", score: 0.83, topicKey: "decision:000002:decision_record_2" }]
      };
    }
  };
  const ragRepository = new PersonaChatReadRepository(pool, { ragSearcher: searcher });

  const relationship = await ragRepository.searchRelationshipMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    query: "过去的交情"
  });
  expect(relationship.profileBlock).toContain("Relationship planning summary.");
  expect(relationship.retrievalMeta).toMatchObject({
    strategy: "rag",
    query: "过去的交情",
    embeddingEndpointId: "endpoint_rag_test",
    hits: [{ refId: `rel:${fixture.contextRoleId}:entry_1`, score: 0.91 }]
  });

  const topic = await ragRepository.searchTopicMemory({ workspaceId: fixture.workspaceId, roleId: fixture.targetRoleId, query: "计划相关" });
  expect(topic.profileBlock).toContain("Topic planning summary.");
  expect(topic.retrievalMeta).toMatchObject({ strategy: "rag", hits: [{ refId: "topic:planning:entry_1", score: 0.88 }] });

  const decision = await ragRepository.searchDecisionMemory({ workspaceId: fixture.workspaceId, roleId: fixture.targetRoleId, query: "遇到阻塞怎么办" });
  expect(decision.profileBlock).toContain("Escalates blockers quickly.");
  expect(decision.profileBlock).not.toContain("Weighs evidence");
  expect(decision.retrievalMeta).toMatchObject({ strategy: "rag" });

  // Directed keys bypass RAG entirely (定向读不走向量检索，无 retrievalMeta)。
  const directed = await ragRepository.searchRelationshipMemory({
    workspaceId: fixture.workspaceId,
    roleId: fixture.targetRoleId,
    counterpartRoleId: fixture.contextRoleId,
    query: "anything"
  });
  expect(directed.retrievalMeta).toBeUndefined();

  // Searcher failure → degraded branch + embedding_unavailable, still a real answer.
  const failingRepository = new PersonaChatReadRepository(pool, {
    ragSearcher: {
      async search() {
        throw new Error("qdrant down");
      }
    }
  });
  const degraded = await failingRepository.searchTopicMemory({ workspaceId: fixture.workspaceId, roleId: fixture.targetRoleId, query: "planning" });
  expect(degraded.profileBlock).toContain("Topic planning summary.");
  expect(degraded.retrievalMeta).toMatchObject({ strategy: "degraded", fallbackReason: "embedding_unavailable" });

  // Zero hits → degraded + rag_zero_hits.
  const zeroHitRepository = new PersonaChatReadRepository(pool, {
    ragSearcher: {
      async search() {
        return { embeddingEndpointId: "endpoint_rag_test", hits: [] };
      }
    }
  });
  const zero = await zeroHitRepository.searchTopicMemory({ workspaceId: fixture.workspaceId, roleId: fixture.targetRoleId, query: "planning" });
  expect(zero.retrievalMeta).toMatchObject({ strategy: "degraded", fallbackReason: "rag_zero_hits" });

  // PERSONA_CHAT_RAG=off byte-identity: no searcher → no retrievalMeta key anywhere.
  const offOutput = await repository.searchTopicMemory({ workspaceId: fixture.workspaceId, roleId: fixture.targetRoleId, query: "planning" });
  expect("retrievalMeta" in offOutput).toBe(false);
  expect(offOutput.profileBlock).toBe(degraded.profileBlock);
}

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
  // E3 decision per-record blocks: one block per record, sortable non-null topic_key per record.
  await insertProfileBlock(
    workspaceId,
    targetRoleId,
    activeCommitId,
    "decision_action",
    "情境「Planning」（段序 1）：Weighs evidence before committing to a plan.",
    undefined,
    "decision:000001:decision_record_1"
  );
  await insertProfileBlock(
    workspaceId,
    targetRoleId,
    activeCommitId,
    "decision_action",
    "情境「Escalation」（段序 2）：Escalates blockers quickly.",
    undefined,
    "decision:000002:decision_record_2"
  );
  await insertProfileBlock(
    workspaceId,
    targetRoleId,
    activeCommitId,
    "relationship_memory",
    "Relationship planning summary.",
    contextRoleId
  );
  await insertProfileBlock(workspaceId, targetRoleId, activeCommitId, "topic_memory", "Topic planning summary.", undefined, "planning");
  await insertPersonaDocument(workspaceId, targetRoleId, activeCommitId, contextRoleId);

  return { workspaceId, targetRoleId, contextRoleId, otherRoleId, activeCommitId, previousCommitId };
}

// Creates a workspace, one target role with two active sessions plus a deleted session, an empty-history
// role, and message rows so listHistorySessions coverage can assert exclusion, counts, and the empty block.
async function createHistorySessionsFixture(): Promise<HistorySessionsFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_hs_${suffix}`;
  const targetRoleId = `role_hs_target_${suffix}`;
  const emptyRoleId = `role_hs_empty_${suffix}`;
  const agentId = `agent_hs_${suffix}`;
  const currentSessionId = `session_hs_current_${suffix}`;
  const otherSessionId = `session_hs_other_${suffix}`;
  const deletedSessionId = `session_hs_deleted_${suffix}`;

  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, "History Sessions Workspace"]);
  await insertWorkspaceRole(workspaceId, targetRoleId, "Target", ["Speaker A"], "target");
  await insertWorkspaceRole(workspaceId, emptyRoleId, "Empty", ["Speaker Z"], "target");
  await pool.query("INSERT INTO persona_agents (id, workspace_id, target_role_id, display_name, status) VALUES ($1, $2, $3, $4, 'active')", [
    agentId,
    workspaceId,
    targetRoleId,
    "History Agent"
  ]);
  await insertChatSessionRow(workspaceId, agentId, targetRoleId, currentSessionId, "active", "Current Session", 3, 4);
  await insertChatSessionRow(workspaceId, agentId, targetRoleId, otherSessionId, "active", null, 1, 2);
  await insertChatSessionRow(workspaceId, agentId, targetRoleId, `${otherSessionId}_imported`, "imported", "Imported Session", 0, 1, "上次两人聊到旅途见闻，约好下次继续。");
  await insertChatSessionRow(workspaceId, agentId, targetRoleId, deletedSessionId, "deleted", "Deleted Session", 5, 6);
  await insertChatHistoryMessage(workspaceId, otherSessionId, `hs_msg_${suffix}_a`, 1);
  await insertChatHistoryMessage(workspaceId, otherSessionId, `hs_msg_${suffix}_b`, 2);
  await insertChatHistoryMessage(workspaceId, currentSessionId, `hs_msg_${suffix}_c`, 3);

  return { workspaceId, targetRoleId, currentSessionId, otherSessionId, deletedSessionId, emptyRoleId };
}

// Creates a 25-message chat history fixture plus a separate workspace/session for scope checks and a
// second same-workspace role for the target-role scope violation case.
async function createChatHistoryFixture(): Promise<ChatHistoryFixture> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_history_${suffix}`;
  const targetRoleId = `role_history_${suffix}`;
  const otherRoleId = `role_history_other_${suffix}`;
  const agentId = `agent_history_${suffix}`;
  const sessionId = `session_history_${suffix}`;
  const crossWorkspaceId = `workspace_history_cross_${suffix}`;
  const crossTargetRoleId = `role_history_cross_${suffix}`;
  const crossAgentId = `agent_history_cross_${suffix}`;
  const crossSessionId = `session_history_cross_${suffix}`;
  const crossSessionMessageId = `history_msg_cross_${suffix}`;

  await createChatSessionFixtureRows(workspaceId, targetRoleId, agentId, sessionId);
  await insertWorkspaceRole(workspaceId, otherRoleId, "Other History Target", ["Speaker O"], "target");
  await createChatSessionFixtureRows(crossWorkspaceId, crossTargetRoleId, crossAgentId, crossSessionId);
  for (let index = 1; index <= 25; index += 1) {
    await insertChatHistoryMessage(workspaceId, sessionId, `history_msg_${suffix}_${formatHistoryIndex(index)}`, index);
  }
  await insertChatHistoryMessage(crossWorkspaceId, crossSessionId, crossSessionMessageId, 1);

  return {
    workspaceId,
    targetRoleId,
    otherRoleId,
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

// Inserts one chat session row with deterministic status, title, and created/updated timestamps.
async function insertChatSessionRow(
  workspaceId: string,
  agentId: string,
  targetRoleId: string,
  sessionId: string,
  status: "active" | "archived" | "imported" | "deleted",
  title: string | null,
  createdMinute: number,
  updatedMinute: number,
  summary: string | null = null
): Promise<void> {
  const createdAt = new Date(Date.UTC(2026, 0, 2, 0, createdMinute, 0)).toISOString();
  const updatedAt = new Date(Date.UTC(2026, 0, 2, 0, updatedMinute, 0)).toISOString();
  await pool.query(
    `INSERT INTO persona_chat_sessions (id, workspace_id, persona_agent_id, target_role_id, status, title, created_at, updated_at, summary)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [sessionId, workspaceId, agentId, targetRoleId, status, title, createdAt, updatedAt, summary]
  );
}

// Verifies the history cursor pages across a same-created_at boundary without dropping the sibling
// turn that shares the cursor's timestamp but has a lower turn_index (084 S1 reviewer follow-up: the
// cursor predicate must be a three-tuple over the full ORDER BY (created_at, turn_index, id)).
async function expectChatHistoryPagesSameTimestampBoundaryRows(): Promise<void> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_cursor_${suffix}`;
  const targetRoleId = `role_cursor_${suffix}`;
  const agentId = `agent_cursor_${suffix}`;
  const sessionId = `session_cursor_${suffix}`;
  await createChatSessionFixtureRows(workspaceId, targetRoleId, agentId, sessionId);

  const sharedTs = new Date(Date.UTC(2026, 0, 5, 0, 10, 0)).toISOString();
  const olderTs = new Date(Date.UTC(2026, 0, 5, 0, 9, 0)).toISOString();
  // The sibling (turn_index 0) is given an id that sorts GREATER than the cursor (turn_index 1) so a
  // two-tuple (created_at, id) predicate would wrongly drop it; the three-tuple fix keeps it.
  const cursorMessageId = `cursor_msg_${suffix}_aaa`;
  const siblingMessageId = `cursor_msg_${suffix}_zzz`;
  const olderMessageId = `cursor_msg_${suffix}_older`;
  await insertChatMessageWithTurn(workspaceId, sessionId, siblingMessageId, "user", "Same timestamp user turn", sharedTs, 0);
  await insertChatMessageWithTurn(workspaceId, sessionId, cursorMessageId, "assistant", "Same timestamp assistant turn", sharedTs, 1);
  await insertChatMessageWithTurn(workspaceId, sessionId, olderMessageId, "user", "Strictly older turn", olderTs, 0);

  const page = await repository.getHistoryMessages({
    workspaceId,
    sessionId,
    targetRoleId,
    beforeMessageId: cursorMessageId,
    limit: 10
  });

  expect(page.profileBlock).toContain("Same timestamp user turn");
  expect(page.profileBlock).toContain("Strictly older turn");
  // The cursor row itself is exclusive.
  expect(page.profileBlock).not.toContain("Same timestamp assistant turn");
}

// Inserts one chat message row with explicit sender, text, created_at, and turn_index.
async function insertChatMessageWithTurn(
  workspaceId: string,
  sessionId: string,
  messageId: string,
  sender: "user" | "assistant",
  text: string,
  createdAt: string,
  turnIndex: number
): Promise<void> {
  await pool.query(
    `INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, channel, content_kind, text, turn_index, created_at)
     VALUES ($1, $2, $3, $4, 'chat', 'text', $5, $6, $7)`,
    [messageId, workspaceId, sessionId, sender, text, turnIndex, createdAt]
  );
}

// Inserts one deterministic chat message row for history pagination tests.
async function insertChatHistoryMessage(workspaceId: string, sessionId: string, messageId: string, index: number): Promise<void> {
  const createdAt = new Date(Date.UTC(2026, 0, 1, 0, index, 0)).toISOString();
  const sender = index % 2 === 0 ? "assistant" : "user";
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

// Inserts one PersonaDocument (v12 shape) fixture row for memory index reads: one relationship for the
// context counterpart, one topic, and two decision records for the importOrdinal-DESC ordering check.
async function insertPersonaDocument(
  workspaceId: string,
  targetRoleId: string,
  personaCommitId: string,
  contextRoleId: string
): Promise<void> {
  const fact = { factId: "fact_1", statement: "Target prefers practical answers." };
  const pattern = { patternId: "pattern_1", summary: "Keeps responses concise." };
  const document = {
    workspaceId,
    targetRoleId,
    personaCommitId,
    roleProfile: { summary: "Practical and concise.", identityFacts: [fact], valuesAndMotivations: [pattern], preferencesAndBoundaries: [pattern] },
    dialogueStyleProfile: { summary: "Direct.", tonePatterns: [pattern], expressionPatterns: [pattern], repairAndBoundaryPatterns: [pattern] },
    decisionActionProfile: {
      currentSummary: "Evidence-oriented.",
      records: [
        {
          entryId: "decision_record_1",
          importOrdinal: 1,
          sourceDocumentIds: ["source_doc_1"],
          subject: "Planning",
          summary: "Weighs evidence before deciding.",
          content: "Weighs evidence before committing to a plan."
        },
        {
          entryId: "decision_record_2",
          importOrdinal: 2,
          sourceDocumentIds: ["source_doc_1"],
          subject: "Escalation",
          summary: "Escalates blockers quickly.",
          content: "Escalates blockers to the team without delay."
        }
      ]
    },
    relationshipMemories: [
      {
        counterpartRoleId: contextRoleId,
        currentSummary: "Coordinates with context role.",
        entries: [
          {
            entryId: `relationship_entry_${contextRoleId}`,
            importOrdinal: 1,
            sourceDocumentIds: ["source_doc_1"],
            summary: "Coordinates with context role.",
            knownFactsAboutCounterpart: [fact],
            interactionPatterns: [pattern],
            relationshipBoundaries: [pattern]
          }
        ]
      }
    ],
    topicMemories: [
      {
        topicKey: "planning",
        normalizedTopic: "Planning",
        currentSummary: "Cares about concrete plans.",
        entries: [
          {
            entryId: "topic_entry_1",
            importOrdinal: 1,
            sourceDocumentIds: ["source_doc_1"],
            summary: "Cares about concrete plans.",
            stanceOrPreference: [pattern],
            ongoingThreads: [pattern]
          }
        ]
      }
    ]
  };
  await pool.query(
    `INSERT INTO persona_documents
       (id, workspace_id, target_role_id, persona_commit_id, document_version, role_profile, dialogue_style_profile, decision_action_profile, relationship_memories, topic_memories, document_hash)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11)`,
    [
      `persona_document_${randomUUID()}`,
      workspaceId,
      targetRoleId,
      personaCommitId,
      personaDocumentVersion,
      JSON.stringify(document.roleProfile),
      JSON.stringify(document.dialogueStyleProfile),
      JSON.stringify(document.decisionActionProfile),
      JSON.stringify(document.relationshipMemories),
      JSON.stringify(document.topicMemories),
      `document_hash_${randomUUID()}`
    ]
  );
}

// Formats a profile block fixture in the model-facing string wrapper. Kept in sync with the
// production NL memory-note renderer's anchor set (profile-build-repository.ts formatProfileBlock,
// renderVersion nl-memory-note.v1): [ProfileBlock] header, section:/commit: lines, renderVersion
// line, and the relationship direction line `A -> B`. Body lines are fixture gists, not JSON.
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
    "renderVersion: nl-memory-note.v1",
    ...(counterpartRoleId === undefined ? [] : [`direction: ${targetRoleId} -> ${counterpartRoleId}`]),
    "content:",
    `- ${summary}`,
    "[/ProfileBlock]"
  ].join("\n");
}

test("profile read tools return role and section string blocks", expectRoleAndSectionReadToolsReturnStringBlocks);
test("relationship and topic search tools return string blocks by object key and query", expectRelationshipAndTopicSearchToolsUseProfileBlocks);
test("decision search returns per-record newest-tail blocks and typed empty section", expectDecisionSearchReturnsPerRecordBlocks);
test("RAG branch routes by hit locators, degrades on failure, and stays byte-identical when off", expectRagBranchRoutesByHitLocatorsAndDegrades);
test("memory index card returns relationship, topic, and decision lists from persona_documents", expectMemoryIndexReturnsThreeLists);
test("profile read tools raise typed empty-section reads for empty role sections", expectEmptySectionsRaiseTypedEmptyReads);
test("list history sessions excludes current and deleted sessions and renders empty block", expectListHistorySessionsExcludesCurrentAndEmptyBlock);
test("chat history read tool pages older messages without writing", expectChatHistoryReadToolPagesOlderMessagesReadOnly);
test("chat history cursor pages same-timestamp boundary rows without dropping the lower turn_index sibling", expectChatHistoryPagesSameTimestampBoundaryRows);
test("chat history read tool rejects cross-scope and cross-role reads", expectChatHistoryReadToolRejectsScopeViolations);
