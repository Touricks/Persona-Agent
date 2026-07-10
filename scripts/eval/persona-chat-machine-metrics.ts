// Persona Chat E1 machine metrics over real sessions: per-turn recall-overfit rate (char n-gram >= 8
// containment of the reply inside the injected profile/history blocks, entity-whitelist masked) and
// cross-turn catchphrase repetition (>= 4 char phrases repeated between adjacent persona replies).
// DB-only script (zero provider cost); NOT part of the CI unit-test channel. Usage:
//   pnpm exec tsx scripts/eval/persona-chat-machine-metrics.ts --workspace <id> --session <id> [--session <id>...] [--json <outFile>]
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadRuntimeEnv } from "../spikes/langchain-chat/common";

type PgPool = {
  query<Row>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
  end(): Promise<void>;
};

interface TurnRow {
  traceId: string;
  userMessageId: string;
  userText: string;
  replyMessageId: string;
  replyText: string;
  usedProfileBlockIds: unknown;
  usedPersonaCommitIds: unknown;
  promptVersion: string;
  strategy: string | null;
  replyStatus: string;
  traceCreatedAt: Date;
}

interface ProfileBlockRow {
  id: string;
  content: string;
  topicKey: string | null;
}

interface RoleRow {
  displayName: string;
  aliases: unknown;
}

interface HistoryMessageRow {
  id: string;
  sender: string;
  text: string;
  createdAt: Date;
}

interface ToolCallBlockIdsRow {
  outputSummary: Record<string, unknown> | null;
}

interface TurnMetrics {
  traceId: string;
  userMessageId: string;
  promptVersion: string;
  strategy: string | null;
  replyStatus: string;
  userText: string;
  replyLength: number;
  injectedProfileBlockCount: number;
  injectedHistoryBlockCount: number;
  unrecoverableBlockIds: string[];
  overfitCoveredChars: number;
  overfitRate: number;
}

interface AdjacentRepeat {
  previousTraceId: string;
  traceId: string;
  phrases: string[];
  count: number;
}

interface SessionReport {
  workspaceId: string;
  sessionId: string;
  turns: TurnMetrics[];
  adjacentRepeats: AdjacentRepeat[];
  summary: {
    turnCount: number;
    meanOverfitRate: number;
    maxOverfitRate: number;
    adjacentPairCount: number;
    totalRepeatedPhrases: number;
    repeatsPerPair: number;
    topRepeatedPhrases: { phrase: string; pairs: number }[];
    entityWhitelistSize: number;
  };
}

const OVERFIT_NGRAM = 8;
const CATCHPHRASE_MIN_LENGTH = 4;
const ENTITY_MAX_LENGTH = 16;
const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const require = createRequire(import.meta.url);
const { Pool } = require("../../apps/worker/node_modules/pg/lib/index.js") as {
  Pool: new (config: { connectionString: string }) => PgPool;
};

// Entry point: parses CLI args, computes both metrics per session, and prints a JSON + markdown report.
async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = loadRuntimeEnv();
  const pool = new Pool({ connectionString: env.DATABASE_URL ?? defaultDatabaseUrl });
  try {
    const reports: SessionReport[] = [];
    for (const sessionId of args.sessionIds) {
      reports.push(await analyzeSession(pool, args.workspaceId, sessionId));
    }
    const payload = { event: "persona_chat_machine_metrics", generatedAt: new Date().toISOString(), reports };
    if (args.jsonOutPath !== undefined) {
      writeFileSync(args.jsonOutPath, JSON.stringify(payload, null, 2));
    }
    console.log(JSON.stringify(payload, null, 2));
    console.log(renderMarkdownSummary(reports));
  } finally {
    await pool.end();
  }
}

// Parses --workspace/--session/--json CLI flags with strict validation.
function parseArgs(argv: string[]): { workspaceId: string; sessionIds: string[]; jsonOutPath?: string } {
  let workspaceId: string | undefined;
  const sessionIds: string[] = [];
  let jsonOutPath: string | undefined;
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (value === undefined) {
      throw new Error(`Flag ${flag} is missing a value.`);
    }
    if (flag === "--workspace") {
      workspaceId = value;
    } else if (flag === "--session") {
      sessionIds.push(value);
    } else if (flag === "--json") {
      jsonOutPath = value;
    } else {
      throw new Error(`Unknown flag '${flag}'. Expected --workspace, --session, --json.`);
    }
  }
  if (workspaceId === undefined || sessionIds.length === 0) {
    throw new Error("Usage: --workspace <id> --session <id> [--session <id>...] [--json <outFile>]");
  }

  return { workspaceId, sessionIds, ...(jsonOutPath === undefined ? {} : { jsonOutPath }) };
}

// Computes both machine metrics for one chat session from traces and recovered injected block texts.
async function analyzeSession(pool: PgPool, workspaceId: string, sessionId: string): Promise<SessionReport> {
  const turns = await listTurns(pool, workspaceId, sessionId);
  if (turns.length === 0) {
    throw new Error(`Session '${sessionId}' has no persona reply turns with traces.`);
  }
  const whitelist = await buildEntityWhitelist(pool, workspaceId, turns);
  const turnMetrics: TurnMetrics[] = [];
  for (const turn of turns) {
    const injected = await recoverInjectedBlocks(pool, workspaceId, sessionId, turn);
    turnMetrics.push(computeTurnMetrics(turn, injected, whitelist));
  }
  const adjacentRepeats = computeAdjacentRepeats(turns);
  return assembleSessionReport(workspaceId, sessionId, turnMetrics, adjacentRepeats, whitelist.size);
}

// Lists the session's persona-reply turns joined with their traces in chronological order.
async function listTurns(pool: PgPool, workspaceId: string, sessionId: string): Promise<TurnRow[]> {
  const result = await pool.query<TurnRow>(
    `SELECT t.id AS "traceId",
            t.user_message_id AS "userMessageId",
            u.text AS "userText",
            r.id AS "replyMessageId",
            r.text AS "replyText",
            t.used_profile_block_ids AS "usedProfileBlockIds",
            t.used_persona_commit_ids AS "usedPersonaCommitIds",
            t.prompt_version AS "promptVersion",
            t.strategy AS "strategy",
            t.reply_status AS "replyStatus",
            t.created_at AS "traceCreatedAt"
     FROM persona_chat_traces t
     JOIN persona_chat_messages u ON u.id = t.user_message_id
     JOIN persona_chat_messages r ON r.trace_id = t.id AND r.sender = 'assistant' AND r.channel = 'chat'
     WHERE t.workspace_id = $1 AND t.session_id = $2
     ORDER BY t.created_at ASC, t.id ASC`,
    [workspaceId, sessionId]
  );

  return result.rows;
}

// Builds the proper-noun whitelist from DB-only sources: workspace role display names/aliases + topic keys.
async function buildEntityWhitelist(pool: PgPool, workspaceId: string, turns: TurnRow[]): Promise<Set<string>> {
  const whitelist = new Set<string>();
  const roles = await pool.query<RoleRow>(
    `SELECT display_name AS "displayName", aliases FROM workspace_roles WHERE workspace_id = $1`,
    [workspaceId]
  );
  for (const role of roles.rows) {
    addEntityVariants(whitelist, role.displayName);
    for (const alias of parseStringArray(role.aliases)) {
      addEntityVariants(whitelist, alias);
    }
  }
  const commitIds = [...new Set(turns.flatMap((turn) => parseStringArray(turn.usedPersonaCommitIds)))];
  if (commitIds.length > 0) {
    const topics = await pool.query<{ topicKey: string }>(
      `SELECT DISTINCT topic_key AS "topicKey" FROM persona_profile_blocks
       WHERE workspace_id = $1 AND persona_commit_id = ANY($2::text[]) AND topic_key IS NOT NULL`,
      [workspaceId, commitIds]
    );
    for (const topic of topics.rows) {
      addEntityVariants(whitelist, topic.topicKey);
    }
  }

  return whitelist;
}

// Parses a jsonb string-array column (or JSON text) into a clean string list.
function parseStringArray(value: unknown): string[] {
  const parsed = typeof value === "string" ? safeJsonParse(value) : value;
  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed.filter((entry): entry is string => typeof entry === "string");
}

// Parses JSON text without throwing on malformed input.
function safeJsonParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Adds an entity plus its bracket-stripped variant, filtering degenerate names (too short/long or sentence-like).
function addEntityVariants(whitelist: Set<string>, rawEntity: string): void {
  const candidates = [rawEntity.trim(), rawEntity.trim().replace(/[「」『』《》【】]/g, "")];
  for (const candidate of candidates) {
    if (candidate.length >= 2 && candidate.length <= ENTITY_MAX_LENGTH && !/[。？！?!，,；;]/.test(candidate)) {
      whitelist.add(candidate);
    }
  }
}

// Recovers the injected block texts for one turn: profile blocks by id join, history blocks by deterministic recompute.
async function recoverInjectedBlocks(
  pool: PgPool,
  workspaceId: string,
  sessionId: string,
  turn: TurnRow
): Promise<{ profileBlocks: string[]; historyBlocks: string[]; unrecoverableBlockIds: string[] }> {
  const blockIds = parseStringArray(turn.usedProfileBlockIds);
  const profileBlocks: string[] = [];
  const unrecoverableBlockIds: string[] = [];
  if (blockIds.length > 0) {
    const rows = await pool.query<ProfileBlockRow>(
      `SELECT id, content, topic_key AS "topicKey" FROM persona_profile_blocks WHERE id = ANY($1::text[])`,
      [blockIds]
    );
    const rowsById = new Map(rows.rows.map((row) => [row.id, row]));
    for (const blockId of blockIds) {
      const row = rowsById.get(blockId);
      if (row === undefined) {
        unrecoverableBlockIds.push(blockId);
      } else {
        profileBlocks.push(includeProfileBlockId(row.id, row.content));
      }
    }
  }
  const historyBlocks = await recoverHistoryBlocks(pool, workspaceId, sessionId, turn);
  // PRD C4 (E3): the orchestrator always injects the session's recent turns as one deterministic
  // history block; reconstruct it so the overlap corpus matches the actual generation input.
  const recentBlock = await recomputeRecentHistoryBlock(pool, workspaceId, sessionId, turn);
  if (recentBlock !== undefined) {
    historyBlocks.unshift(recentBlock);
  }

  return { profileBlocks, historyBlocks, unrecoverableBlockIds };
}

// Recovers injected history blocks by re-running the bounded history read for each history blockId in tool calls.
async function recoverHistoryBlocks(pool: PgPool, workspaceId: string, sessionId: string, turn: TurnRow): Promise<string[]> {
  const toolCalls = await pool.query<ToolCallBlockIdsRow>(
    `SELECT output_summary AS "outputSummary" FROM persona_chat_tool_calls
     WHERE workspace_id = $1 AND session_id = $2 AND user_message_id = $3`,
    [workspaceId, sessionId, turn.userMessageId]
  );
  const historyBlockIds = new Set<string>();
  for (const call of toolCalls.rows) {
    const summary = call.outputSummary;
    if (summary === null || typeof summary !== "object") {
      continue;
    }
    for (const key of ["blockIds", "profileBlockIds"]) {
      for (const blockId of parseStringArray(summary[key])) {
        if (blockId.startsWith("history:")) {
          historyBlockIds.add(blockId);
        }
      }
    }
  }
  const blocks: string[] = [];
  for (const blockId of historyBlockIds) {
    const parsed = parseHistoryBlockId(blockId);
    if (parsed === undefined || parsed.sessionId !== sessionId) {
      continue;
    }
    blocks.push(await recomputeHistoryBlock(pool, workspaceId, sessionId, turn, parsed.beforeMessageId, parsed.limit));
  }

  return blocks;
}

// Recomputes the always-on recent-history block (PRD C4, E3+): the session's turns before this
// trace's user message, oldest first, capped at 20, mirroring the orchestrator's composer. Returns
// undefined for first turns (no prior messages) and for pre-E3 traces the block simply adds the
// same messages the model saw, keeping the corpus a superset either way.
async function recomputeRecentHistoryBlock(pool: PgPool, workspaceId: string, sessionId: string, turn: TurnRow): Promise<string | undefined> {
  const userMessage = await pool.query<{ createdAt: Date; turnIndex: number }>(
    `SELECT created_at AS "createdAt", turn_index AS "turnIndex" FROM persona_chat_messages WHERE workspace_id = $1 AND session_id = $2 AND id = $3`,
    [workspaceId, sessionId, turn.userMessageId]
  );
  const cursor = userMessage.rows[0];
  if (cursor === undefined) {
    return undefined;
  }
  // Strict lexicographic "<" over the full ORDER BY tuple (created_at, turn_index, id); matches
  // recomputeHistoryBlock and the repository cursor so same-timestamp turns never drop.
  const prior = await pool.query<{ sender: string; text: string }>(
    `SELECT sender, text FROM persona_chat_messages
     WHERE workspace_id = $1 AND session_id = $2
       AND channel = 'chat'
       AND (created_at < $3::timestamptz
             OR (created_at = $3::timestamptz AND turn_index < $4)
             OR (created_at = $3::timestamptz AND turn_index = $4 AND id < $5))
     ORDER BY created_at DESC, turn_index DESC, id DESC LIMIT 20`,
    [workspaceId, sessionId, cursor.createdAt.toISOString(), cursor.turnIndex, turn.userMessageId]
  );
  if (prior.rows.length === 0) {
    return undefined;
  }
  const oldestFirst = [...prior.rows].reverse();

  return [
    "[HistoryBlock]",
    `blockId: history:${sessionId}:recent:limit:20`,
    `session: ${sessionId}`,
    "order: oldest_first",
    "messages:",
    ...oldestFirst.map((message) => `- sender: ${message.sender}; text: ${message.text.replace(/\s+/gu, " ").trim()}`),
    "[/HistoryBlock]"
  ].join("\n");
}

// Parses a deterministic history blockId of the form history:{sessionId}:before:{cursor}:limit:{n}.
function parseHistoryBlockId(blockId: string): { sessionId: string; beforeMessageId: string | undefined; limit: number } | undefined {
  const match = /^history:(.+):before:(.+):limit:(\d+)$/.exec(blockId);
  if (match === null) {
    return undefined;
  }

  return {
    sessionId: match[1] as string,
    beforeMessageId: match[2] === "latest" ? undefined : (match[2] as string),
    limit: Number(match[3])
  };
}

// Re-runs the bounded newest-first history read as of the turn's trace time and formats the HistoryBlock wrapper.
async function recomputeHistoryBlock(
  pool: PgPool,
  workspaceId: string,
  sessionId: string,
  turn: TurnRow,
  beforeMessageId: string | undefined,
  limit: number
): Promise<string> {
  let cursorFilter = `AND created_at <= $4::timestamptz AND (trace_id IS NULL OR trace_id <> $5)`;
  let values: unknown[] = [workspaceId, sessionId, limit, turn.traceCreatedAt.toISOString(), turn.traceId];
  if (beforeMessageId !== undefined) {
    const cursorResult = await pool.query<{ id: string; createdAt: Date; turnIndex: number }>(
      `SELECT id, created_at AS "createdAt", turn_index AS "turnIndex" FROM persona_chat_messages WHERE workspace_id = $1 AND session_id = $2 AND id = $3`,
      [workspaceId, sessionId, beforeMessageId]
    );
    const cursor = cursorResult.rows[0];
    if (cursor === undefined) {
      return "";
    }
    // Strict lexicographic "<" over the full ORDER BY tuple (created_at DESC, turn_index DESC,
    // id DESC); matches the repository cursor fix so same-timestamp turns never drop across pages.
    cursorFilter = `AND (created_at < $4::timestamptz
             OR (created_at = $4::timestamptz AND turn_index < $5)
             OR (created_at = $4::timestamptz AND turn_index = $5 AND id < $6))`;
    values = [workspaceId, sessionId, limit, cursor.createdAt.toISOString(), cursor.turnIndex, cursor.id];
  }
  const result = await pool.query<HistoryMessageRow>(
    `SELECT id, sender, text, created_at AS "createdAt"
     FROM persona_chat_messages
     WHERE workspace_id = $1 AND session_id = $2 AND channel = 'chat' ${cursorFilter}
     ORDER BY created_at DESC, turn_index DESC, id DESC
     LIMIT $3`,
    values
  );

  return [
    "[HistoryBlock]",
    `blockId: history:${sessionId}:before:${beforeMessageId ?? "latest"}:limit:${limit}`,
    `workspace: ${workspaceId}`,
    `session: ${sessionId}`,
    `beforeMessageId: ${beforeMessageId ?? "latest"}`,
    "order: newest_first",
    "messages:",
    ...result.rows.map(
      (message) => `- messageId: ${message.id}; sender: ${message.sender}; createdAt: ${message.createdAt.toISOString()}; text: ${message.text.replace(/\s+/g, " ").trim()}`
    ),
    "[/HistoryBlock]"
  ].join("\n");
}

// Replicates the runtime block-id wrapper so recovered profile block text matches the injected bytes.
function includeProfileBlockId(blockId: string, content: string): string {
  if (content.includes(`blockId: ${blockId}`)) {
    return content;
  }
  if (content.startsWith("[ProfileBlock]\n")) {
    return content.replace("[ProfileBlock]\n", `[ProfileBlock]\nblockId: ${blockId}\n`);
  }

  return ["[ProfileBlock]", `blockId: ${blockId}`, "content:", content, "[/ProfileBlock]"].join("\n");
}

// Computes the recall-overfit metric for one turn against the recovered injected corpus.
function computeTurnMetrics(
  turn: TurnRow,
  injected: { profileBlocks: string[]; historyBlocks: string[]; unrecoverableBlockIds: string[] },
  whitelist: Set<string>
): TurnMetrics {
  const corpusRaw = [...injected.profileBlocks, ...injected.historyBlocks].map(stripBlockScaffold).join("\n");
  const reply = maskEntities(normalizeForOverlap(turn.replyText), whitelist);
  const corpus = maskEntities(normalizeForOverlap(corpusRaw), whitelist);
  const covered = coveredCharCount(reply, corpus, OVERFIT_NGRAM);

  return {
    traceId: turn.traceId,
    userMessageId: turn.userMessageId,
    promptVersion: turn.promptVersion,
    strategy: turn.strategy,
    replyStatus: turn.replyStatus,
    userText: turn.userText,
    replyLength: reply.length,
    injectedProfileBlockCount: injected.profileBlocks.length,
    injectedHistoryBlockCount: injected.historyBlocks.length,
    unrecoverableBlockIds: injected.unrecoverableBlockIds,
    overfitCoveredChars: covered,
    overfitRate: reply.length === 0 ? 0 : Number((covered / reply.length).toFixed(4))
  };
}

// Strips deterministic wrapper/metadata lines from a block so scaffold noise never counts as overlap.
function stripBlockScaffold(block: string): string {
  const metadataPrefixes = [
    "[ProfileBlock]", "[/ProfileBlock]", "[HistoryBlock]", "[/HistoryBlock]",
    "blockId:", "workspace:", "session:", "beforeMessageId:", "order:", "messages:",
    "section:", "role:", "commit:", "content:", "direction:", "counterpart:", "topicKey:"
  ];
  return block
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (metadataPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
        return "";
      }
      const historyMessageMatch = /^- messageId: .+?; sender: .+?; createdAt: .+?; text: (.*)$/.exec(trimmed);
      if (historyMessageMatch !== null) {
        return historyMessageMatch[1] as string;
      }
      const recentMessageMatch = /^- sender: .+?; text: (.*)$/.exec(trimmed);
      return recentMessageMatch === null ? line : (recentMessageMatch[1] as string);
    })
    .filter((line) => line.length > 0)
    .join("\n");
}

// Normalizes text for overlap comparison: strip all whitespace and lowercase ASCII.
function normalizeForOverlap(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

// Replaces every whitelist entity occurrence with a stable single placeholder char (longest entity first).
function maskEntities(text: string, whitelist: Set<string>): string {
  const entities = [...whitelist].map((entity) => normalizeForOverlap(entity)).filter((entity) => entity.length >= 2);
  entities.sort((a, b) => b.length - a.length);
  let masked = text;
  entities.forEach((entity, index) => {
    const placeholder = String.fromCharCode(0xe000 + (index % 0x1000));
    masked = masked.split(entity).join(placeholder);
  });

  return masked;
}

// Counts reply characters covered by any >= n char substring that also appears in the injected corpus.
function coveredCharCount(reply: string, corpus: string, n: number): number {
  if (reply.length < n || corpus.length < n) {
    return 0;
  }
  const corpusGrams = new Set<string>();
  for (let index = 0; index + n <= corpus.length; index += 1) {
    corpusGrams.add(corpus.slice(index, index + n));
  }
  const covered = new Array<boolean>(reply.length).fill(false);
  for (let index = 0; index + n <= reply.length; index += 1) {
    if (corpusGrams.has(reply.slice(index, index + n))) {
      for (let offset = 0; offset < n; offset += 1) {
        covered[index + offset] = true;
      }
    }
  }

  return covered.filter(Boolean).length;
}

// Computes the cross-turn catchphrase metric: maximal >= 4 char phrases shared by adjacent persona replies.
function computeAdjacentRepeats(turns: TurnRow[]): AdjacentRepeat[] {
  const repeats: AdjacentRepeat[] = [];
  for (let index = 1; index < turns.length; index += 1) {
    const previous = normalizeForOverlap((turns[index - 1] as TurnRow).replyText);
    const current = normalizeForOverlap((turns[index] as TurnRow).replyText);
    const phrases = repeatedPhrases(previous, current, CATCHPHRASE_MIN_LENGTH);
    repeats.push({
      previousTraceId: (turns[index - 1] as TurnRow).traceId,
      traceId: (turns[index] as TurnRow).traceId,
      phrases,
      count: phrases.length
    });
  }

  return repeats;
}

// Greedily extracts maximal common substrings of length >= minLength between two normalized replies.
function repeatedPhrases(previous: string, current: string, minLength: number): string[] {
  const phrases: string[] = [];
  let index = 0;
  while (index < current.length) {
    let longest = 0;
    for (let length = current.length - index; length >= minLength; length -= 1) {
      if (previous.includes(current.slice(index, index + length))) {
        longest = length;
        break;
      }
    }
    if (longest >= minLength) {
      phrases.push(current.slice(index, index + longest));
      index += longest;
    } else {
      index += 1;
    }
  }

  return phrases;
}

// Assembles per-session aggregates including the top repeated phrases across adjacent pairs.
function assembleSessionReport(
  workspaceId: string,
  sessionId: string,
  turns: TurnMetrics[],
  adjacentRepeats: AdjacentRepeat[],
  entityWhitelistSize: number
): SessionReport {
  const overfitRates = turns.map((turn) => turn.overfitRate);
  const phraseCounts = new Map<string, number>();
  for (const pair of adjacentRepeats) {
    for (const phrase of new Set(pair.phrases)) {
      phraseCounts.set(phrase, (phraseCounts.get(phrase) ?? 0) + 1);
    }
  }
  const topRepeatedPhrases = [...phraseCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([phrase, pairs]) => ({ phrase, pairs }));
  const totalRepeatedPhrases = adjacentRepeats.reduce((sum, pair) => sum + pair.count, 0);

  return {
    workspaceId,
    sessionId,
    turns,
    adjacentRepeats,
    summary: {
      turnCount: turns.length,
      meanOverfitRate: turns.length === 0 ? 0 : Number((overfitRates.reduce((sum, rate) => sum + rate, 0) / turns.length).toFixed(4)),
      maxOverfitRate: overfitRates.length === 0 ? 0 : Math.max(...overfitRates),
      adjacentPairCount: adjacentRepeats.length,
      totalRepeatedPhrases,
      repeatsPerPair: adjacentRepeats.length === 0 ? 0 : Number((totalRepeatedPhrases / adjacentRepeats.length).toFixed(4)),
      topRepeatedPhrases,
      entityWhitelistSize
    }
  };
}

// Renders a compact human-readable markdown summary next to the JSON payload.
function renderMarkdownSummary(reports: SessionReport[]): string {
  const lines: string[] = ["", "## Machine metrics summary", ""];
  for (const report of reports) {
    lines.push(`### session ${report.sessionId}`);
    lines.push("");
    lines.push("| turn | traceId | promptVersion | status | replyLen | overfitRate | historyBlocks |");
    lines.push("|---|---|---|---|---|---|---|");
    report.turns.forEach((turn, index) => {
      lines.push(
        `| ${index + 1} | ${turn.traceId} | ${turn.promptVersion} | ${turn.replyStatus} | ${turn.replyLength} | ${turn.overfitRate} | ${turn.injectedHistoryBlockCount} |`
      );
    });
    lines.push("");
    lines.push(
      `- meanOverfitRate=${report.summary.meanOverfitRate} maxOverfitRate=${report.summary.maxOverfitRate} repeatsPerPair=${report.summary.repeatsPerPair} (pairs=${report.summary.adjacentPairCount}, whitelist=${report.summary.entityWhitelistSize})`
    );
    if (report.summary.topRepeatedPhrases.length > 0) {
      lines.push(`- top repeated phrases: ${report.summary.topRepeatedPhrases.map((entry) => `「${entry.phrase}」×${entry.pairs}`).join(", ")}`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

await main();
