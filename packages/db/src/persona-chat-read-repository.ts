// Repository for Persona Chat profile read tools that return string block wrappers.
import type { Pool, QueryResult, QueryResultRow } from "pg";
import type { PersonaChatMessageDbRow } from "./persona-chat-message-row";
import {
  getHistoryMessagesInputSchema,
  getRoleProfileBlockInputSchema,
  listHistorySessionsInputSchema,
  listWorkspaceRolesToolInputSchema,
  profileReadToolOutputSchema,
  searchDecisionMemoryInputSchema,
  searchRelationshipMemoryInputSchema,
  searchTopicMemoryInputSchema,
  type GetHistoryMessagesInput,
  type GetRoleProfileBlockInput,
  type ListHistorySessionsInput,
  type ListWorkspaceRolesToolInput,
  type ProfileReadToolOutput,
  type RoleProfileBlockSection,
  type SearchDecisionMemoryInput,
  type SearchRelationshipMemoryInput,
  type SearchTopicMemoryInput
} from "@persona-memory/contracts";

export type PersonaChatReadRepositoryErrorCode =
  | "WORKSPACE_NOT_FOUND"
  | "WORKSPACE_ROLE_NOT_FOUND"
  | "PERSONA_HEAD_NOT_FOUND"
  | "PERSONA_COMMIT_NOT_FOUND"
  | "PROFILE_BLOCK_NOT_FOUND"
  | "PROFILE_SECTION_EMPTY"
  | "CHAT_HISTORY_SCOPE_VIOLATION";

// Voice-Core memory index card read model (E3): the compact per-commit relationship/topic/decision
// registry the orchestrator renders into personaIdentity so the model knows which memory objects exist
// before it decides which search_*_memory tool to call. Purely derived from persona_documents jsonb.
export interface MemoryIndexRelationshipEntry {
  counterpartRoleId: string;
  counterpartDisplayName: string;
  currentSummary: string;
}

export interface MemoryIndexTopicEntry {
  topicKey: string;
  currentSummary: string;
}

export interface MemoryIndexDecisionEntry {
  subject: string;
  summary: string;
  importOrdinal: number;
}

export interface MemoryIndexRead {
  relationships: MemoryIndexRelationshipEntry[];
  topics: MemoryIndexTopicEntry[];
  decisions: MemoryIndexDecisionEntry[];
}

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

interface WorkspaceRoleDisplayRow {
  displayName: string;
}

interface HistorySessionReadRow {
  id: string;
  title: string | null;
  summary: string | null;
  status: string;
  createdAt: Date;
  messageCount: number;
}

interface MemoryIndexReadRow {
  docCount: number;
  relationships: MemoryIndexRelationshipEntry[] | null;
  topics: MemoryIndexTopicEntry[] | null;
  decisions: MemoryIndexDecisionEntry[] | null;
}

interface ChatHistoryCursorRow {
  id: string;
  createdAt: Date;
  turnIndex: number;
}

type ChatHistoryMessageRow = Pick<PersonaChatMessageDbRow, "id" | "sender" | "text" | "createdAt">;

export class PersonaChatReadRepositoryError extends Error {
  readonly code: PersonaChatReadRepositoryErrorCode;

  // Creates a typed profile-read repository error for API and DeepAgent mapping.
  constructor(code: PersonaChatReadRepositoryErrorCode, message: string) {
    super(message);
    this.name = "PersonaChatReadRepositoryError";
    this.code = code;
  }
}

// Structural RAG searcher port (ADR-018/E4): one query embedding + scoped qdrant top-k. Kept as a
// local interface so packages/db never depends on the embedding package; app composition roots
// inject @persona-memory/embedding's createPersonaMemoryRagSearcher when PERSONA_CHAT_RAG=on.
export interface PersonaMemoryRagSearcher {
  search(input: {
    workspaceId: string;
    targetRoleId: string;
    personaCommitId: string;
    blockKind: "relationship_entry" | "topic_entry" | "decision_record";
    query: string;
    limit: number;
  }): Promise<{
    embeddingEndpointId: string;
    hits: Array<{ refId: string; score: number; counterpartRoleId?: string; topicKey?: string }>;
  }>;
}

export class PersonaChatReadRepository {
  private readonly pool: Pool;
  private readonly ragSearcher: PersonaMemoryRagSearcher | undefined;

  // Creates a Persona Chat read repository backed by a pg Pool. When a ragSearcher is injected
  // (PERSONA_CHAT_RAG=on), the three search tools try the RAG branch first and degrade to the E3
  // branches on any embedding/qdrant failure; without it the E3 behavior is byte-identical.
  constructor(pool: Pool, options: { ragSearcher?: PersonaMemoryRagSearcher } = {}) {
    this.pool = pool;
    this.ragSearcher = options.ragSearcher;
  }

  // Lists workspace roles as a string block for role resolution tools.
  async listWorkspaceRoles(input: ListWorkspaceRolesToolInput): Promise<ProfileReadToolOutput> {
    const parsed = listWorkspaceRolesToolInputSchema.parse(input);
    await assertWorkspaceExists(this.pool, parsed.workspaceId);
    const roles = await listWorkspaceRoleRows(this.pool, parsed.workspaceId);

    return profileReadToolOutputSchema.parse({ profileBlock: formatWorkspaceRolesBlock(parsed.workspaceId, roles) });
  }

  // Reads a role-level Voice-Core profile section block (role_profile/dialogue_style) from the active or
  // selected commit. Orchestrator-side deterministic fetch (ADR-017 v2), not a loop tool.
  async getRoleProfileBlock(input: GetRoleProfileBlockInput): Promise<ProfileReadToolOutput> {
    const parsed = getRoleProfileBlockInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.roleId, parsed.personaCommitId);
    const profileBlock = await getRoleSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.section);

    return profileReadToolOutputSchema.parse({ profileBlock });
  }

  // Searches the target's relationship memory (ADR-017 v2 unified search tool). An explicit
  // counterpartRoleId resolves the directed per-counterpart block; otherwise the query degrades to a
  // content ILIKE match, newest block first. An empty section fails soft as PROFILE_SECTION_EMPTY.
  async searchRelationshipMemory(input: SearchRelationshipMemoryInput): Promise<ProfileReadToolOutput> {
    const parsed = searchRelationshipMemoryInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.roleId, parsed.personaCommitId);
    // RAG branch (query-driven only; an explicit counterpartRoleId stays a directed read):
    if (this.ragSearcher !== undefined && parsed.counterpartRoleId === undefined) {
      const rag = await this.tryRagSearch("relationship_entry", parsed.workspaceId, parsed.roleId, commitId, parsed.query, 3);
      const topCounterpart = rag.hits.find((hit) => hit.counterpartRoleId !== undefined)?.counterpartRoleId;
      if (rag.fallbackReason === undefined && topCounterpart !== undefined) {
        const profileBlock = await searchRelationshipSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.query, topCounterpart);
        return profileReadToolOutputSchema.parse({ profileBlock, retrievalMeta: ragMeta("rag", parsed.query, rag) });
      }
      const profileBlock = await searchRelationshipSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.query, undefined);
      return profileReadToolOutputSchema.parse({ profileBlock, retrievalMeta: ragMeta("degraded", parsed.query, rag) });
    }
    const profileBlock = await searchRelationshipSectionProfileBlock(
      this.pool,
      parsed.workspaceId,
      parsed.roleId,
      commitId,
      parsed.query,
      parsed.counterpartRoleId
    );

    return profileReadToolOutputSchema.parse({ profileBlock });
  }

  // Searches topic memory (ADR-017 v2). An explicit topicKey matches on the key with exact-first
  // ordering; otherwise the query matches key or content. An empty section fails soft as
  // PROFILE_SECTION_EMPTY.
  async searchTopicMemory(input: SearchTopicMemoryInput): Promise<ProfileReadToolOutput> {
    const parsed = searchTopicMemoryInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.roleId, parsed.personaCommitId);
    if (this.ragSearcher !== undefined && parsed.topicKey === undefined) {
      const rag = await this.tryRagSearch("topic_entry", parsed.workspaceId, parsed.roleId, commitId, parsed.query, 3);
      const topKey = rag.hits.find((hit) => hit.topicKey !== undefined)?.topicKey;
      if (rag.fallbackReason === undefined && topKey !== undefined) {
        const profileBlock = await searchTopicSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.query, topKey);
        return profileReadToolOutputSchema.parse({ profileBlock, retrievalMeta: ragMeta("rag", parsed.query, rag) });
      }
      const profileBlock = await searchTopicSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.query, undefined);
      return profileReadToolOutputSchema.parse({ profileBlock, retrievalMeta: ragMeta("degraded", parsed.query, rag) });
    }
    const profileBlock = await searchTopicSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.query, parsed.topicKey);

    return profileReadToolOutputSchema.parse({ profileBlock });
  }

  // Searches decision memory over the E3 per-record decision_action blocks (ADR-017 v2). Filters by
  // subject or query; when the filter matches nothing it degrades to the newest N records (record-list
  // tail). Returns the matched blocks joined into one profileBlock string. A section with no decision
  // rows at all fails soft as PROFILE_SECTION_EMPTY.
  async searchDecisionMemory(input: SearchDecisionMemoryInput): Promise<ProfileReadToolOutput> {
    const parsed = searchDecisionMemoryInputSchema.parse(input);
    const commitId = await resolvePersonaCommitId(this.pool, parsed.workspaceId, parsed.roleId, parsed.personaCommitId);
    if (this.ragSearcher !== undefined && parsed.subject === undefined) {
      const rag = await this.tryRagSearch("decision_record", parsed.workspaceId, parsed.roleId, commitId, parsed.query, 3);
      const recordKeys = rag.hits.flatMap((hit) => (hit.topicKey === undefined ? [] : [hit.topicKey]));
      if (rag.fallbackReason === undefined && recordKeys.length > 0) {
        const profileBlock = await fetchDecisionBlocksByRecordKeys(this.pool, parsed.workspaceId, parsed.roleId, commitId, recordKeys);
        if (profileBlock !== undefined) {
          return profileReadToolOutputSchema.parse({ profileBlock, retrievalMeta: ragMeta("rag", parsed.query, rag) });
        }
      }
      const profileBlock = await searchDecisionSectionProfileBlock(this.pool, parsed.workspaceId, parsed.roleId, commitId, parsed.query, undefined);
      return profileReadToolOutputSchema.parse({ profileBlock, retrievalMeta: ragMeta("degraded", parsed.query, rag) });
    }
    const profileBlock = await searchDecisionSectionProfileBlock(
      this.pool,
      parsed.workspaceId,
      parsed.roleId,
      commitId,
      parsed.query,
      parsed.subject
    );

    return profileReadToolOutputSchema.parse({ profileBlock });
  }

  // One guarded RAG pass: any embedding/qdrant failure or zero hits degrades (never throws, never
  // mocks); the caller records the reason in retrievalMeta so traces show why the branch degraded.
  private async tryRagSearch(
    blockKind: "relationship_entry" | "topic_entry" | "decision_record",
    workspaceId: string,
    targetRoleId: string,
    personaCommitId: string,
    query: string,
    limit: number
  ): Promise<RagPassResult> {
    if (this.ragSearcher === undefined) {
      return { hits: [], fallbackReason: "embedding_unavailable" };
    }
    try {
      const result = await this.ragSearcher.search({ workspaceId, targetRoleId, personaCommitId, blockKind, query, limit });
      if (result.hits.length === 0) {
        return { hits: [], embeddingEndpointId: result.embeddingEndpointId, fallbackReason: "rag_zero_hits" };
      }
      return { hits: result.hits, embeddingEndpointId: result.embeddingEndpointId };
    } catch {
      return { hits: [], fallbackReason: "embedding_unavailable" };
    }
  }

  // Lists prior chat session headers for a target persona (ADR-017 v2), excluding the current session and
  // deleted sessions, newest-updated first. An empty history list is a normal answer, not an error.
  async listHistorySessions(input: ListHistorySessionsInput & { excludeSessionId?: string }): Promise<ProfileReadToolOutput> {
    const { excludeSessionId, ...rest } = input;
    const parsed = listHistorySessionsInputSchema.parse(rest);
    const displayName = await getWorkspaceRoleDisplayName(this.pool, parsed.workspaceId, parsed.targetRoleId);
    const sessions = await listHistorySessionRows(this.pool, parsed.workspaceId, parsed.targetRoleId, excludeSessionId);

    return profileReadToolOutputSchema.parse({
      profileBlock: formatHistorySessionsBlock(parsed.workspaceId, parsed.targetRoleId, displayName, sessions)
    });
  }

  // Reads older Persona Chat history before an exclusive boundary as a deterministic string block
  // (ADR-017 v2). Enforces that the requested session belongs to the given target role in the workspace.
  async getHistoryMessages(input: GetHistoryMessagesInput & { targetRoleId: string }): Promise<ProfileReadToolOutput> {
    const { targetRoleId, ...rest } = input;
    const parsed = getHistoryMessagesInputSchema.parse(rest);
    await assertChatSessionBelongsToRole(this.pool, parsed.workspaceId, parsed.sessionId, targetRoleId);
    const cursor = await resolveChatHistoryCursor(this.pool, parsed.workspaceId, parsed.sessionId, parsed.beforeMessageId);
    const messages = await listChatHistoryMessages(this.pool, parsed.workspaceId, parsed.sessionId, cursor, parsed.limit ?? 20);

    return profileReadToolOutputSchema.parse({
      profileBlock: formatChatHistoryBlock(parsed.workspaceId, parsed.sessionId, parsed.beforeMessageId, parsed.limit ?? 20, messages)
    });
  }

  // Reads the Voice-Core memory index card for a commit: the relationship/topic/decision registry the
  // orchestrator renders into personaIdentity. Derived purely from the persona_documents jsonb snapshot;
  // a missing document raises PERSONA_COMMIT_NOT_FOUND.
  async readMemoryIndex(workspaceId: string, targetRoleId: string, personaCommitId: string): Promise<MemoryIndexRead> {
    const result = await this.pool.query<MemoryIndexReadRow>(
      `WITH doc AS (
         SELECT workspace_id, target_role_id, relationship_memories, topic_memories, decision_action_profile
         FROM persona_documents
         WHERE workspace_id = $1 AND target_role_id = $2 AND persona_commit_id = $3
       ),
       rels AS (
         SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'counterpartRoleId', rel->>'counterpartRoleId',
               'counterpartDisplayName', coalesce(wr.display_name, rel->>'counterpartRoleId'),
               'currentSummary', rel->>'currentSummary'
             )
             ORDER BY rel->>'counterpartRoleId'
           ),
           '[]'::jsonb
         ) AS items
         FROM doc
         CROSS JOIN LATERAL jsonb_array_elements(doc.relationship_memories) AS rel
         LEFT JOIN workspace_roles wr ON wr.id = rel->>'counterpartRoleId' AND wr.workspace_id = doc.workspace_id
       ),
       topics AS (
         SELECT coalesce(
           jsonb_agg(
             jsonb_build_object('topicKey', t->>'topicKey', 'currentSummary', t->>'currentSummary')
             ORDER BY t->>'topicKey'
           ),
           '[]'::jsonb
         ) AS items
         FROM doc
         CROSS JOIN LATERAL jsonb_array_elements(doc.topic_memories) AS t
       ),
       decisions AS (
         SELECT coalesce(
           jsonb_agg(
             jsonb_build_object('subject', d->>'subject', 'summary', d->>'summary', 'importOrdinal', (d->>'importOrdinal')::int)
             ORDER BY (d->>'importOrdinal')::int DESC
           ),
           '[]'::jsonb
         ) AS items
         FROM doc
         CROSS JOIN LATERAL jsonb_array_elements(doc.decision_action_profile->'records') AS d
       )
       SELECT
         (SELECT count(*) FROM doc)::int AS "docCount",
         (SELECT items FROM rels) AS "relationships",
         (SELECT items FROM topics) AS "topics",
         (SELECT items FROM decisions) AS "decisions"`,
      [workspaceId, targetRoleId, personaCommitId]
    );
    const row = result.rows[0];
    if (row === undefined || row.docCount === 0) {
      throw new PersonaChatReadRepositoryError(
        "PERSONA_COMMIT_NOT_FOUND",
        `PersonaDocument for role '${targetRoleId}' at commit '${personaCommitId}' was not found.`
      );
    }

    return {
      relationships: row.relationships ?? [],
      topics: row.topics ?? [],
      decisions: row.decisions ?? []
    };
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

// Reads a workspace role display name for the history-session block header, raising WORKSPACE_ROLE_NOT_FOUND
// when the target role is absent so a zero-session list still renders a valid, role-scoped header.
async function getWorkspaceRoleDisplayName(queryable: Queryable, workspaceId: string, roleId: string): Promise<string> {
  const result = await queryable.query<WorkspaceRoleDisplayRow>(
    `SELECT display_name AS "displayName" FROM workspace_roles WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, roleId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new PersonaChatReadRepositoryError("WORKSPACE_ROLE_NOT_FOUND", `Workspace role '${roleId}' was not found.`);
  }

  return row.displayName;
}

// Verifies a chat session belongs to the requested target role in the workspace before history reads. A
// session of another target role (or another workspace) is a CHAT_HISTORY_SCOPE_VIOLATION.
async function assertChatSessionBelongsToRole(
  queryable: Queryable,
  workspaceId: string,
  sessionId: string,
  targetRoleId: string
): Promise<void> {
  const result = await queryable.query<{ id: string }>(
    "SELECT id FROM persona_chat_sessions WHERE workspace_id = $1 AND id = $2 AND target_role_id = $3",
    [workspaceId, sessionId, targetRoleId]
  );
  if (result.rows[0] === undefined) {
    throw new PersonaChatReadRepositoryError(
      "CHAT_HISTORY_SCOPE_VIOLATION",
      `Chat session '${sessionId}' does not belong to role '${targetRoleId}' in workspace '${workspaceId}'.`
    );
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

// Reads a role profile or dialogue style block (the two Voice-Core identity sections).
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

  return requiredProfileBlock(result.rows, `Profile block '${section}' was not found.`, "PROFILE_SECTION_EMPTY");
}

// Searches relationship-memory blocks: an explicit counterpart resolves the directed per-counterpart
// block; otherwise the query degrades to a content ILIKE match, newest block first. Empty →
// PROFILE_SECTION_EMPTY (unified fail-soft with the other degradable sections).
// Result of one guarded RAG pass (hits + optional degrade reason).
interface RagPassResult {
  hits: Array<{ refId: string; score: number; counterpartRoleId?: string; topicKey?: string }>;
  embeddingEndpointId?: string;
  fallbackReason?: string;
}

// Builds the backend-owned retrievalMeta recorded into tool-call traces (ADR-018/E4).
function ragMeta(strategy: "rag" | "degraded", query: string, pass: RagPassResult): Record<string, unknown> {
  return {
    strategy,
    query,
    hits: pass.hits.map((hit) => ({ refId: hit.refId, score: hit.score })),
    ...(pass.embeddingEndpointId === undefined ? {} : { embeddingEndpointId: pass.embeddingEndpointId }),
    ...(pass.fallbackReason === undefined ? {} : { fallbackReason: pass.fallbackReason })
  };
}

// Fetches decision_action blocks by their per-record sortable keys (RAG hit locators), newest first;
// undefined when none of the keys resolve (caller then degrades to the filter path).
async function fetchDecisionBlocksByRecordKeys(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  recordKeys: readonly string[]
): Promise<string | undefined> {
  const result = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE workspace_id = $1
       AND target_role_id = $2
       AND persona_commit_id = $3
       AND section = 'decision_action'
       AND topic_key = ANY($4::text[])
     ORDER BY topic_key DESC
     LIMIT 3`,
    [workspaceId, roleId, personaCommitId, [...recordKeys]]
  );
  if (result.rows.length === 0) {
    return undefined;
  }

  return result.rows.map((row) => includeProfileBlockId(row.id, row.content)).join("\n\n");
}

async function searchRelationshipSectionProfileBlock(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  query: string,
  counterpartRoleId: string | undefined
): Promise<string> {
  if (counterpartRoleId !== undefined) {
    const byCounterpart = await queryable.query<ProfileBlockReadRow>(
      `SELECT id, content
       FROM persona_profile_blocks
       WHERE workspace_id = $1
         AND target_role_id = $2
         AND persona_commit_id = $3
         AND section = 'relationship_memory'
         AND counterpart_role_id = $4
       LIMIT 1`,
      [workspaceId, roleId, personaCommitId, counterpartRoleId]
    );

    return requiredProfileBlock(byCounterpart.rows, `Relationship memory for '${counterpartRoleId}' is empty.`, "PROFILE_SECTION_EMPTY");
  }

  const byQuery = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE workspace_id = $1
       AND target_role_id = $2
       AND persona_commit_id = $3
       AND section = 'relationship_memory'
       AND content ILIKE '%' || $4 || '%'
     ORDER BY generated_at DESC, id ASC
     LIMIT 1`,
    [workspaceId, roleId, personaCommitId, query]
  );

  return requiredProfileBlock(byQuery.rows, `Relationship memory for query '${query}' is empty.`, "PROFILE_SECTION_EMPTY");
}

// Searches topic-memory blocks. An explicit topicKey matches on the key text (exact-first ordering);
// otherwise the query matches key or content. Empty → PROFILE_SECTION_EMPTY.
async function searchTopicSectionProfileBlock(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  query: string,
  topicKey: string | undefined
): Promise<string> {
  const needle = topicKey ?? query;
  const matchClause = topicKey === undefined ? "(topic_key ILIKE $4 OR content ILIKE $4)" : "topic_key ILIKE $4";
  const result = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE workspace_id = $1
       AND target_role_id = $2
       AND persona_commit_id = $3
       AND section = 'topic_memory'
       AND ${matchClause}
     ORDER BY
       CASE WHEN lower(topic_key) = lower($5) THEN 0 ELSE 1 END,
       length(COALESCE(topic_key, '')) ASC,
       generated_at DESC
     LIMIT 1`,
    [workspaceId, roleId, personaCommitId, `%${needle}%`, needle]
  );

  return requiredProfileBlock(result.rows, `Topic memory for '${needle}' is empty.`, "PROFILE_SECTION_EMPTY");
}

// Searches decision-memory over the E3 per-record decision_action blocks. Filters by subject
// (content/key) or query (content); when the filter matches nothing it degrades to the newest N records
// (record-list tail by topic_key DESC). Returns the matched blocks joined into one string, each already
// carrying its own [ProfileBlock] wrapper. A section with no decision rows at all → PROFILE_SECTION_EMPTY.
async function searchDecisionSectionProfileBlock(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  query: string,
  subject: string | undefined
): Promise<string> {
  const filtered = await queryDecisionRecordRows(queryable, workspaceId, roleId, personaCommitId, subject !== undefined ? { subject } : { query });
  const rows = filtered.length > 0 ? filtered : await queryDecisionRecordRows(queryable, workspaceId, roleId, personaCommitId, "tail");
  if (rows.length === 0) {
    throw new PersonaChatReadRepositoryError("PROFILE_SECTION_EMPTY", `Decision memory is empty for role '${roleId}'.`);
  }

  return rows.map((row) => includeProfileBlockId(row.id, row.content)).join("\n\n");
}

// One decision-record query pass. A subject filter matches content OR topic_key; a query filter matches
// content; the "tail" mode drops all filters and returns the newest records. Every pass orders by
// topic_key DESC (importOrdinal-sortable key, newest record first) and caps at three records.
async function queryDecisionRecordRows(
  queryable: Queryable,
  workspaceId: string,
  roleId: string,
  personaCommitId: string,
  filter: { subject: string } | { query: string } | "tail"
): Promise<ProfileBlockReadRow[]> {
  const baseWhere = `workspace_id = $1 AND target_role_id = $2 AND persona_commit_id = $3 AND section = 'decision_action'`;
  if (filter === "tail") {
    const result = await queryable.query<ProfileBlockReadRow>(
      `SELECT id, content FROM persona_profile_blocks WHERE ${baseWhere} ORDER BY topic_key DESC LIMIT 3`,
      [workspaceId, roleId, personaCommitId]
    );

    return result.rows;
  }
  if ("subject" in filter) {
    const result = await queryable.query<ProfileBlockReadRow>(
      `SELECT id, content
       FROM persona_profile_blocks
       WHERE ${baseWhere} AND (content ILIKE $4 OR topic_key ILIKE $4)
       ORDER BY topic_key DESC
       LIMIT 3`,
      [workspaceId, roleId, personaCommitId, `%${filter.subject}%`]
    );

    return result.rows;
  }
  const result = await queryable.query<ProfileBlockReadRow>(
    `SELECT id, content
     FROM persona_profile_blocks
     WHERE ${baseWhere} AND content ILIKE $4
     ORDER BY topic_key DESC
     LIMIT 3`,
    [workspaceId, roleId, personaCommitId, `%${filter.query}%`]
  );

  return result.rows;
}

// Lists prior chat session rows for a target persona with message counts, excluding the current session
// and deleted sessions, newest-updated first (id tiebreak). The LEFT JOIN count precedent follows
// trace-console-repository.ts's listChatSessionSummaries.
async function listHistorySessionRows(
  queryable: Queryable,
  workspaceId: string,
  targetRoleId: string,
  excludeSessionId: string | undefined
): Promise<HistorySessionReadRow[]> {
  const result = await queryable.query<HistorySessionReadRow>(
    `SELECT
       pcs.id AS "id",
       pcs.title AS "title",
       pcs.summary AS "summary",
       pcs.status AS "status",
       pcs.created_at AS "createdAt",
       count(pcm.id)::int AS "messageCount"
     FROM persona_chat_sessions pcs
     LEFT JOIN persona_chat_messages pcm ON pcm.session_id = pcs.id AND pcm.channel = 'chat'
     WHERE pcs.workspace_id = $1
       AND pcs.target_role_id = $2
       AND pcs.status <> 'deleted'
       AND ($3::text IS NULL OR pcs.id <> $3)
     GROUP BY pcs.id
     ORDER BY pcs.updated_at DESC, pcs.id ASC
     LIMIT 20`,
    [workspaceId, targetRoleId, excludeSessionId ?? null]
  );

  return result.rows;
}

// Resolves the exclusive history cursor and rejects cross-session or cross-workspace message ids.
async function resolveChatHistoryCursor(
  queryable: Queryable,
  workspaceId: string,
  sessionId: string,
  beforeMessageId: string | undefined
): Promise<ChatHistoryCursorRow | undefined> {
  if (beforeMessageId === undefined) {
    return undefined;
  }

  const result = await queryable.query<ChatHistoryCursorRow>(
    `SELECT id, created_at AS "createdAt", turn_index AS "turnIndex"
     FROM persona_chat_messages
     WHERE workspace_id = $1 AND session_id = $2 AND id = $3`,
    [workspaceId, sessionId, beforeMessageId]
  );
  const cursor = result.rows[0];
  if (cursor === undefined) {
    throw new PersonaChatReadRepositoryError(
      "CHAT_HISTORY_SCOPE_VIOLATION",
      `History cursor message '${beforeMessageId}' does not belong to session '${sessionId}' in workspace '${workspaceId}'.`
    );
  }

  return cursor;
}

// Lists chat messages before the cursor in newest-first order for deterministic pagination.
async function listChatHistoryMessages(
  queryable: Queryable,
  workspaceId: string,
  sessionId: string,
  cursor: ChatHistoryCursorRow | undefined,
  limit: number
): Promise<ChatHistoryMessageRow[]> {
  // The cursor predicate must be the strict lexicographic "<" over the exact ORDER BY tuple
  // (created_at DESC, turn_index DESC, id DESC); a two-tuple (created_at, id) would drop rows when a
  // same-transaction turn shares created_at with the cursor row (084 S1 reviewer follow-up).
  const cursorFilter =
    cursor === undefined
      ? ""
      : `AND (created_at < $4::timestamptz
             OR (created_at = $4::timestamptz AND turn_index < $5)
             OR (created_at = $4::timestamptz AND turn_index = $5 AND id < $6))`;
  const values =
    cursor === undefined
      ? [workspaceId, sessionId, limit]
      : [workspaceId, sessionId, limit, cursor.createdAt.toISOString(), cursor.turnIndex, cursor.id];
  const result = await queryable.query<ChatHistoryMessageRow>(
    `SELECT id, sender, text, created_at AS "createdAt"
     FROM persona_chat_messages
     WHERE workspace_id = $1
       AND session_id = $2
       AND channel = 'chat'
       ${cursorFilter}
     ORDER BY created_at DESC, turn_index DESC, id DESC
     LIMIT $3`,
    values
  );

  return result.rows;
}

// Formats prior chat session headers as a stable string block. Summary lines are intentionally absent
// until the E5 import/沉淀 flow fills them; a zero-session list renders `sessions: none` (a normal answer).
function formatHistorySessionsBlock(
  workspaceId: string,
  targetRoleId: string,
  displayName: string,
  sessions: HistorySessionReadRow[]
): string {
  const header = [
    "[HistorySessions]",
    `blockId: history_sessions:${targetRoleId}`,
    `workspace: ${workspaceId}`,
    `targetRole: ${targetRoleId} (${displayName})`
  ];
  const body = sessions.length === 0 ? ["sessions: none"] : ["sessions:", ...sessions.map(formatHistorySessionLine)];

  return [...header, ...body, "[/HistorySessions]"].join("\n");
}

// Formats one prior session header line for the HistorySessions block.
// E5 (ADR-003 A3): sessions carry a summary line ONLY after an explicit import/沉淀 action
// generated one — ordinary sessions render without the summary segment.
function formatHistorySessionLine(session: HistorySessionReadRow): string {
  const base = `- sessionId: ${session.id}; createdAt: ${session.createdAt.toISOString()}; title: ${
    session.title ?? "(untitled)"
  }; status: ${session.status}; messageCount: ${session.messageCount}`;

  return session.summary === null ? base : `${base}; summary: ${singleLineText(session.summary)}`;
}

// Formats chat history as a stable string block without exposing mutable database rows as JSON.
function formatChatHistoryBlock(
  workspaceId: string,
  sessionId: string,
  beforeMessageId: string | undefined,
  limit: number,
  messages: ChatHistoryMessageRow[]
): string {
  return [
    "[HistoryBlock]",
    `blockId: history:${sessionId}:before:${beforeMessageId ?? "latest"}:limit:${limit}`,
    `workspace: ${workspaceId}`,
    `session: ${sessionId}`,
    `beforeMessageId: ${beforeMessageId ?? "latest"}`,
    "order: newest_first",
    "messages:",
    ...messages.map(formatChatHistoryMessageLine),
    "[/HistoryBlock]"
  ].join("\n");
}

// Formats a single chat message line for the HistoryBlock wrapper.
function formatChatHistoryMessageLine(message: ChatHistoryMessageRow): string {
  return `- messageId: ${message.id}; sender: ${message.sender}; createdAt: ${message.createdAt.toISOString()}; text: ${singleLineText(
    message.text ?? ""
  )}`;
}

// Normalizes multiline chat text into one deterministic line for history blocks.
function singleLineText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Returns the first string block or raises a typed empty-section / missing-block error.
// Callers pass the empty-result error code so consumers can distinguish a section that
// simply has no persona_profile_blocks rows (PROFILE_SECTION_EMPTY, a degradable empty
// domain for chat fail-soft) from a genuine read failure surfaced elsewhere in the chain.
function requiredProfileBlock(
  rows: ProfileBlockReadRow[],
  message: string,
  emptyErrorCode: PersonaChatReadRepositoryErrorCode = "PROFILE_BLOCK_NOT_FOUND"
): string {
  const row = rows[0];
  if (row === undefined) {
    throw new PersonaChatReadRepositoryError(emptyErrorCode, message);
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
