import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { PersonaChatReadRepository, PersonaChatTraceRepository } from "../../../packages/db/src/index";
import { createArkResponsesChatModel, PersonaChatOrchestrator } from "../../../packages/deepagent-runtime/src/index";
import { ResponsesPersonaChatReplyProvider } from "../../../apps/worker/src/persona-chat-reply-provider";
import { loadTextProviderConfig } from "../../../apps/worker/src/profile-extraction-provider";
import { loadRuntimeEnv } from "./common";

interface SmokeScope {
  workspaceId: string;
  targetRoleId: string;
  commitId: string;
  sessionId: string;
  userMessageId: string;
}

interface TraceRow {
  id: string;
  strategy: "fixed" | "langchain" | null;
  fallbackReason: string | null;
  rounds: number | null;
  stopReason: "completed" | "max_rounds" | "fallback" | "already_completed" | null;
  replyStatus: "answered" | "needs_clarification" | "insufficient_profile";
}

interface ToolCallRow {
  toolName: string;
  toolKind: string;
  status: string;
}

type PgPool = {
  query<Row>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
  end(): Promise<void>;
};

const require = createRequire(import.meta.url);
const { Pool } = require("../../../apps/worker/node_modules/pg/lib/index.js") as {
  Pool: new (config: { connectionString: string }) => PgPool;
};
const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";

async function main(): Promise<void> {
  const env = loadRuntimeEnv();
  assertLangChainTracingDisabled(env);
  const pool = new Pool({ connectionString: env.DATABASE_URL ?? defaultDatabaseUrl });
  try {
    const scope = await seedSmokeScope(pool);
    const textProviderConfig = loadTextProviderConfig(env);
    const orchestrator = new PersonaChatOrchestrator({
      profileReader: new PersonaChatReadRepository(pool as never),
      provider: new ResponsesPersonaChatReplyProvider(textProviderConfig, { enabled: false, traceFilePath: "" }),
      repository: new PersonaChatTraceRepository(pool as never),
      runtime: "langchain",
      langchainModel: createArkResponsesChatModel(textProviderConfig)
    });
    const result = await orchestrator.generateReply({
      workspaceId: scope.workspaceId,
      sessionId: scope.sessionId,
      userMessageId: scope.userMessageId
    });
    if (result.traceId === undefined) {
      throw new Error("Smoke run completed without a trace id.");
    }

    const trace = await getTrace(pool, result.traceId);
    const toolCalls = await listTraceToolCalls(pool, result.traceId);
    assertSuccessfulLangChainTrace(trace, toolCalls);
    console.log(JSON.stringify({ event: "p3_langchain_runtime_smoke", trace, scope, toolCalls }, null, 2));
  } finally {
    await pool.end();
  }
}

function assertLangChainTracingDisabled(env: Record<string, string | undefined>): void {
  if (env.LANGCHAIN_TRACING_V2 !== undefined && env.LANGCHAIN_TRACING_V2.length > 0) {
    throw new Error("LANGCHAIN_TRACING_V2 must be unset for P3 runtime smoke.");
  }
}

async function seedSmokeScope(pool: PgPool): Promise<SmokeScope> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_p3_langchain_${suffix}`;
  const targetRoleId = `role_p3_langchain_${suffix}`;
  const commitId = `commit_p3_langchain_${suffix}`;
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, `P3 LangChain Smoke ${suffix}`]);
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, $2, $3, '[]'::jsonb, 'target')",
    [targetRoleId, workspaceId, `P3 Target ${suffix}`]
  );
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, $2, $3, 1, 'conversation_profile_merge', $4, $5)`,
    [commitId, workspaceId, targetRoleId, `source_p3_${suffix}`, `document_p3_${suffix}`]
  );
  await insertProfileBlock(pool, workspaceId, targetRoleId, commitId, "role_profile", "Prefers direct execution plans with crisp tradeoffs.");
  await insertProfileBlock(pool, workspaceId, targetRoleId, commitId, "dialogue_style", "Uses concise wording and avoids overexplaining.");
  await insertProfileBlock(pool, workspaceId, targetRoleId, commitId, "decision_action", "Chooses bounded next actions before broad redesign.");
  await insertProfileBlock(pool, workspaceId, targetRoleId, commitId, "topic_memory", "Planning work should preserve runtime evidence.", "planning");
  await pool.query("INSERT INTO persona_heads (workspace_id, target_role_id, active_commit_id) VALUES ($1, $2, $3)", [
    workspaceId,
    targetRoleId,
    commitId
  ]);

  const repository = new PersonaChatTraceRepository(pool as never);
  const session = await repository.startPersonaChatSession({
    workspaceId,
    targetRoleId,
    defaultCommitId: commitId,
    title: "P3 LangChain runtime smoke"
  });
  const userMessageId = `chat_message_p3_${randomUUID()}`;
  await pool.query(
    `INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, text)
     VALUES ($1, $2, $3, 'user', $4)`,
    [
      userMessageId,
      workspaceId,
      session.id,
      "Runtime smoke: use get_role_profile_block for role_profile first, then call emit_persona_reply_signals with no ambiguity or missing profile signals. The final reply can mention planning."
    ]
  );

  return { workspaceId, targetRoleId, commitId, sessionId: session.id, userMessageId };
}

async function insertProfileBlock(
  pool: PgPool,
  workspaceId: string,
  targetRoleId: string,
  commitId: string,
  section: "role_profile" | "dialogue_style" | "decision_action" | "topic_memory",
  sentence: string,
  topicKey?: string
): Promise<void> {
  const blockId = `block_p3_${section}_${randomUUID().slice(0, 8)}`;
  const content = [
    "[ProfileBlock]",
    `blockId: ${blockId}`,
    `workspace: ${workspaceId}`,
    `role: ${targetRoleId}`,
    `commit: ${commitId}`,
    `section: ${section}`,
    "content:",
    `- ${sentence}`,
    "[/ProfileBlock]"
  ].join("\n");
  await pool.query(
    `INSERT INTO persona_profile_blocks
       (id, workspace_id, target_role_id, persona_commit_id, section, topic_key, content, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [blockId, workspaceId, targetRoleId, commitId, section, topicKey ?? null, content, sha256Hex(content)]
  );
}

async function getTrace(pool: PgPool, traceId: string): Promise<TraceRow> {
  const result = await pool.query<TraceRow>(
    `SELECT
       id,
       strategy,
       fallback_reason AS "fallbackReason",
       rounds,
       stop_reason AS "stopReason",
       reply_status AS "replyStatus"
     FROM persona_chat_traces
     WHERE id = $1`,
    [traceId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error(`Trace ${traceId} was not persisted.`);
  }

  return row;
}

async function listTraceToolCalls(pool: PgPool, traceId: string): Promise<ToolCallRow[]> {
  const result = await pool.query<ToolCallRow>(
    `SELECT
       tool_call.tool_name AS "toolName",
       tool_call.tool_kind AS "toolKind",
       tool_call.status
     FROM persona_chat_traces trace
     CROSS JOIN LATERAL jsonb_array_elements_text(trace.tool_call_trace_ids) WITH ORDINALITY AS ordered(tool_call_id, position)
     JOIN persona_chat_tool_calls tool_call ON tool_call.id = ordered.tool_call_id
     WHERE trace.id = $1
     ORDER BY ordered.position ASC`,
    [traceId]
  );

  return result.rows;
}

function assertSuccessfulLangChainTrace(trace: TraceRow, toolCalls: readonly ToolCallRow[]): void {
  if (trace.strategy !== "langchain") {
    throw new Error(`Expected strategy=langchain, received ${String(trace.strategy)}.`);
  }
  if (trace.fallbackReason !== null) {
    throw new Error(`Expected fallbackReason=null, received ${trace.fallbackReason}.`);
  }
  const hasReadTool = toolCalls.some((toolCall) => toolCall.toolKind === "profile_read" && toolCall.status === "succeeded");
  const hasSignalsTool = toolCalls.some((toolCall) => toolCall.toolName === "emit_persona_reply_signals" && toolCall.status === "succeeded");
  if (!hasReadTool || !hasSignalsTool) {
    throw new Error("Expected persisted tool calls to include at least one read tool and emit_persona_reply_signals.");
  }
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

await main();
