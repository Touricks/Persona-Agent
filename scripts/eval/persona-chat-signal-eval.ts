import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { PersonaChatReadRepository, PersonaChatTraceRepository } from "../../packages/db/src/index";
import { createArkResponsesChatModel, PersonaChatOrchestrator } from "../../packages/deepagent-runtime/src/index";
import { personaChatSignalFixtures, type PersonaChatSignalFixture } from "../../packages/deepagent-runtime/src/__fixtures__/persona-chat-signal-fixtures";
import { ResponsesPersonaChatReplyProvider } from "../../apps/worker/src/persona-chat-reply-provider";
import { loadTextProviderConfig } from "../../apps/worker/src/profile-extraction-provider";
import { loadRuntimeEnv } from "../spikes/langchain-chat/common";

type PgPool = {
  query<Row>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
  end(): Promise<void>;
};

interface EvalScope {
  workspaceId: string;
  targetRoleId: string;
  counterpartRoleId: string;
  commitId: string;
  sessionId: string;
  userMessageId: string;
  relationshipBlockId: string;
  topicBlockId: string;
}

interface TraceRow {
  id: string;
  strategy: "fixed" | "langchain" | null;
  fallbackReason: string | null;
  replyStatus: "answered" | "needs_clarification" | "insufficient_profile";
  usedProfileBlockIds: unknown;
}

interface ToolCallRow {
  toolName: string;
  toolKind: string;
  status: string;
  outputSummary: Record<string, unknown>;
}

interface EvalResult {
  fixtureId: string;
  passed: boolean;
  traceId: string;
  checks: Record<string, boolean>;
  toolNames: string[];
  replyText: string;
}

const requiredFixtureIds = ["zh_ambiguous_topic", "zh_topic_project_rhythm", "zh_counterpart_named"] as const;
const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const require = createRequire(import.meta.url);
const { Pool } = require("../../apps/worker/node_modules/pg/lib/index.js") as {
  Pool: new (config: { connectionString: string }) => PgPool;
};

async function main(): Promise<void> {
  const env = loadRuntimeEnv();
  assertProviderGate(env);
  const pool = new Pool({ connectionString: env.DATABASE_URL ?? defaultDatabaseUrl });
  try {
    const textProviderConfig = loadTextProviderConfig(env);
    const results: EvalResult[] = [];
    for (const fixtureId of requiredFixtureIds) {
      const fixture = requireFixture(fixtureId);
      const scope = await seedEvalScope(pool, fixture);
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
        throw new Error(`Fixture ${fixture.id} completed without trace id.`);
      }
      results.push(await evaluateFixtureResult(pool, fixture, scope, result.traceId));
    }

    console.log(JSON.stringify({ event: "persona_chat_signal_eval", results }, null, 2));
    if (results.some((result) => !result.passed)) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

function assertProviderGate(env: Record<string, string | undefined>): void {
  for (const key of ["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY"]) {
    if (env[key] === undefined || env[key]?.trim().length === 0) {
      throw new Error(`${key} is required for Persona Chat signal eval.`);
    }
  }
  if (env.LANGCHAIN_TRACING_V2 !== undefined && env.LANGCHAIN_TRACING_V2.length > 0) {
    throw new Error("LANGCHAIN_TRACING_V2 must be unset for Persona Chat signal eval.");
  }
}

function requireFixture(fixtureId: (typeof requiredFixtureIds)[number]): PersonaChatSignalFixture {
  const fixture = personaChatSignalFixtures.find((item) => item.id === fixtureId);
  if (fixture === undefined) {
    throw new Error(`Missing Persona Chat signal fixture '${fixtureId}'.`);
  }

  return fixture;
}

async function seedEvalScope(pool: PgPool, fixture: PersonaChatSignalFixture): Promise<EvalScope> {
  const suffix = randomUUID().slice(0, 8);
  const workspaceId = `workspace_p4_signal_${suffix}`;
  const targetRoleId = `role_p4_target_${suffix}`;
  const counterpartRoleId = `role_p4_counterpart_${suffix}`;
  const commitId = `commit_p4_signal_${suffix}`;
  await pool.query("INSERT INTO workspaces (id, display_name) VALUES ($1, $2)", [workspaceId, `P4 Signal Eval ${suffix}`]);
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, $2, $3, '[]'::jsonb, 'target')",
    [targetRoleId, workspaceId, `目标角色${suffix}`]
  );
  await pool.query(
    "INSERT INTO workspace_roles (id, workspace_id, display_name, aliases, profile_class) VALUES ($1, $2, $3, '[]'::jsonb, 'context')",
    [counterpartRoleId, workspaceId, fixture.counterpartDisplayName ?? "李雷"]
  );
  await pool.query(
    `INSERT INTO persona_version_commits
       (id, workspace_id, target_role_id, commit_number, trigger, source_manifest_hash, profile_document_hash)
     VALUES ($1, $2, $3, 1, 'conversation_profile_merge', $4, $5)`,
    [commitId, workspaceId, targetRoleId, `source_p4_${suffix}`, `document_p4_${suffix}`]
  );
  await insertEvalProfileBlock(pool, workspaceId, targetRoleId, commitId, "role_profile", "目标角色偏好直接、克制、先给边界。");
  await insertEvalProfileBlock(pool, workspaceId, targetRoleId, commitId, "dialogue_style", "中文表达简洁，常用一个明确问题收束歧义。");
  await insertEvalProfileBlock(pool, workspaceId, targetRoleId, commitId, "decision_action", "遇到规划问题会先确认约束，再给下一步。");
  const topicBlockId = await insertEvalProfileBlock(pool, workspaceId, targetRoleId, commitId, "topic_memory", "项目节奏需要先对齐里程碑、风险和负责人。", {
    topicKey: fixture.topicKey ?? "项目节奏"
  });
  const relationshipBlockId = await insertEvalProfileBlock(
    pool,
    workspaceId,
    targetRoleId,
    commitId,
    "relationship_memory",
    "与李雷协作时，目标角色会先确认分工，再推动同步。",
    { counterpartRoleId }
  );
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
    title: `P4 ${fixture.id}`
  });
  const userMessageId = `chat_message_p4_${randomUUID()}`;
  await pool.query(
    "INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, text) VALUES ($1, $2, $3, 'user', $4)",
    [userMessageId, workspaceId, session.id, fixture.userMessageText]
  );

  return { workspaceId, targetRoleId, counterpartRoleId, commitId, sessionId: session.id, userMessageId, relationshipBlockId, topicBlockId };
}

async function insertEvalProfileBlock(
  pool: PgPool,
  workspaceId: string,
  targetRoleId: string,
  commitId: string,
  section: "role_profile" | "dialogue_style" | "decision_action" | "relationship_memory" | "topic_memory",
  sentence: string,
  input: { counterpartRoleId?: string; topicKey?: string } = {}
): Promise<string> {
  const blockId = `block_p4_${section}_${randomUUID().slice(0, 8)}`;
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
       (id, workspace_id, target_role_id, persona_commit_id, section, counterpart_role_id, topic_key, content, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [blockId, workspaceId, targetRoleId, commitId, section, input.counterpartRoleId ?? null, input.topicKey ?? null, content, sha256Hex(content)]
  );

  return blockId;
}

async function evaluateFixtureResult(pool: PgPool, fixture: PersonaChatSignalFixture, scope: EvalScope, traceId: string): Promise<EvalResult> {
  const trace = await getTrace(pool, traceId);
  const toolCalls = await listToolCalls(pool, traceId);
  const replyText = await getReplyText(pool, traceId);
  const usedProfileBlockIds = Array.isArray(trace.usedProfileBlockIds) ? trace.usedProfileBlockIds.filter((item): item is string => typeof item === "string") : [];
  const statusToolCall = toolCalls.find((toolCall) => toolCall.toolName === "assess_persona_reply_status");
  const checks: Record<string, boolean> = {
    strategyLangChain: trace.strategy === "langchain",
    noFallback: trace.fallbackReason === null,
    signalSourceModel: statusToolCall?.outputSummary.signalSource === "model",
    replyStatus: trace.replyStatus === fixture.expectedStatus
  };

  if (fixture.id === "zh_ambiguous_topic") {
    checks.oneClarifyingQuestion = countQuestionMarks(replyText) === 1 && /[?？]\s*$/u.test(replyText.trim());
  }
  if (fixture.id === "zh_topic_project_rhythm") {
    checks.topicToolCalled = toolCalls.some((toolCall) => toolCall.toolName === "search_topic_profile_block" && toolCall.status === "succeeded");
    checks.topicBlockUsed = usedProfileBlockIds.includes(scope.topicBlockId);
  }
  if (fixture.id === "zh_counterpart_named") {
    checks.relationshipToolCalled = toolCalls.some((toolCall) => toolCall.toolName === "get_relationship_profile_block" && toolCall.status === "succeeded");
    checks.relationshipBlockUsed = usedProfileBlockIds.includes(scope.relationshipBlockId);
  }

  return {
    fixtureId: fixture.id,
    passed: Object.values(checks).every(Boolean),
    traceId,
    checks,
    toolNames: toolCalls.map((toolCall) => toolCall.toolName),
    replyText
  };
}

async function getTrace(pool: PgPool, traceId: string): Promise<TraceRow> {
  const result = await pool.query<TraceRow>(
    `SELECT
       id,
       strategy,
       fallback_reason AS "fallbackReason",
       reply_status AS "replyStatus",
       used_profile_block_ids AS "usedProfileBlockIds"
     FROM persona_chat_traces
     WHERE id = $1`,
    [traceId]
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new Error(`Missing trace '${traceId}'.`);
  }

  return row;
}

async function listToolCalls(pool: PgPool, traceId: string): Promise<ToolCallRow[]> {
  const result = await pool.query<ToolCallRow>(
    `SELECT
       tool_call.tool_name AS "toolName",
       tool_call.tool_kind AS "toolKind",
       tool_call.status,
       tool_call.output_summary AS "outputSummary"
     FROM persona_chat_traces trace
     CROSS JOIN LATERAL jsonb_array_elements_text(trace.tool_call_trace_ids) WITH ORDINALITY AS ordered(tool_call_id, position)
     JOIN persona_chat_tool_calls tool_call ON tool_call.id = ordered.tool_call_id
     WHERE trace.id = $1
     ORDER BY ordered.position ASC`,
    [traceId]
  );

  return result.rows;
}

async function getReplyText(pool: PgPool, traceId: string): Promise<string> {
  const result = await pool.query<{ text: string }>(
    "SELECT text FROM persona_chat_messages WHERE trace_id = $1 AND sender = 'assistant' AND channel = 'chat' ORDER BY created_at ASC, turn_index ASC LIMIT 1",
    [traceId]
  );
  const text = result.rows[0]?.text;
  if (text === undefined) {
    throw new Error(`Missing persona reply for trace '${traceId}'.`);
  }

  return text;
}

function countQuestionMarks(value: string): number {
  return [...value].filter((character) => character === "?" || character === "？").length;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

await main();
