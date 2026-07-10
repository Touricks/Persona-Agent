// Persona Chat E1 blind test #1 driver: runs the fixed question set through the in-process
// orchestrator for two prompt arms ({baseline v2, v3} via AI_PROMPT_OVERRIDES), each arm x N rounds
// in fresh sessions over the SAME persona commit, and records replies + trace ids + arm proof
// (persona_chat_traces.prompt_version) for the judge and machine-metrics stages.
// Provider-backed; NOT part of the CI unit-test channel. Usage:
//   pnpm exec tsx scripts/eval/persona-chat-blindtest-e1.ts --fixture <e1-fixture.json> [--target 「博士」] [--rounds 2] [--out <runsJsonPath>]
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PersonaChatReadRepository, PersonaChatTraceRepository } from "../../packages/db/src/index";
import { createArkResponsesChatModel, PersonaChatOrchestrator } from "../../packages/deepagent-runtime/src/index";
import { ResponsesPersonaChatReplyProvider } from "../../apps/worker/src/persona-chat-reply-provider";
import { loadTextProviderConfig } from "../../apps/worker/src/profile-extraction-provider";
import { loadRuntimeEnv } from "../spikes/langchain-chat/common";
import { e1BlindTestQuestions, type E1BlindTestQuestion } from "./fixtures/e1-blindtest-questions";

type PgPool = {
  query<Row>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
  end(): Promise<void>;
};

interface FixtureFile {
  workspaceId: string;
  targetRoles: { roleId: string; displayName: string }[];
}

interface Arm {
  armId: string;
  override: string;
  expectedPromptVersion: string;
}

interface TurnRecord {
  questionId: string;
  questionType: E1BlindTestQuestion["type"];
  questionText: string;
  userMessageId: string;
  traceId: string;
  replyText: string;
  replyStatus: string;
  promptVersion: string;
  strategy: string | null;
  expectedStatus?: string;
}

interface RunRecord {
  armId: string;
  round: number;
  sessionId: string;
  turns: TurnRecord[];
}

// 087 §10.1 / D4 eval baseline: {v3, v4}. v2 was retired (087 §8) and can no longer be an override
// arm, so the former baseline-v2 arm is retargeted to the v3 rollback arm and the second arm to the
// v4 default. (This slice does not run the script; only the arm targets/assertions are synced.)
const arms: Arm[] = [
  {
    armId: "v3",
    override: "persona.reply.generate.v1=prompt.persona.reply.generate.v3",
    expectedPromptVersion: "persona-reply-generate-v3"
  },
  {
    armId: "v4",
    override: "persona.reply.generate.v1=prompt.persona.reply.generate.v4",
    expectedPromptVersion: "persona-reply-generate-v4"
  }
];
const defaultDatabaseUrl = "postgres://persona_memory:persona_memory@localhost:5433/persona_memory";
const require = createRequire(import.meta.url);
const { Pool } = require("../../apps/worker/node_modules/pg/lib/index.js") as {
  Pool: new (config: { connectionString: string }) => PgPool;
};

// Entry point: runs every arm x round x question through the in-process orchestrator and saves runs JSON.
async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = loadRuntimeEnv();
  assertProviderGate(env);
  const fixture = JSON.parse(readFileSync(args.fixturePath, "utf8")) as FixtureFile;
  const targetRole = fixture.targetRoles.find((role) => role.displayName === args.targetDisplayName);
  if (targetRole === undefined) {
    throw new Error(`Target role '${args.targetDisplayName}' is not present in the fixture file.`);
  }

  const pool = new Pool({ connectionString: env.DATABASE_URL ?? defaultDatabaseUrl });
  try {
    const activeCommitId = await requireActiveCommitId(pool, fixture.workspaceId, targetRole.roleId);
    console.log(`workspace=${fixture.workspaceId} target=${targetRole.displayName} commit=${activeCommitId}`);
    const textProviderConfig = loadTextProviderConfig(env);
    const repository = new PersonaChatTraceRepository(pool as never);
    const runs: RunRecord[] = [];
    for (const arm of arms) {
      process.env.AI_PROMPT_OVERRIDES = arm.override;
      for (let round = 1; round <= args.rounds; round += 1) {
        const session = await repository.startPersonaChatSession({
          workspaceId: fixture.workspaceId,
          targetRoleId: targetRole.roleId,
          defaultCommitId: activeCommitId,
          title: `E1 blindtest ${arm.armId} r${round}`
        });
        console.log(`--- arm=${arm.armId} round=${round} session=${session.id} ---`);
        const orchestrator = new PersonaChatOrchestrator({
          profileReader: new PersonaChatReadRepository(pool as never),
          provider: new ResponsesPersonaChatReplyProvider(textProviderConfig, { enabled: false, traceFilePath: "" }),
          repository,
          runtime: "langchain",
          langchainModel: createArkResponsesChatModel(textProviderConfig)
        });
        const turns: TurnRecord[] = [];
        for (const question of e1BlindTestQuestions) {
          turns.push(await runTurn(pool, orchestrator, fixture.workspaceId, session.id, arm, question));
        }
        runs.push({ armId: arm.armId, round, sessionId: session.id, turns });
      }
    }
    delete process.env.AI_PROMPT_OVERRIDES;

    const payload = {
      event: "persona_chat_blindtest_e1_runs",
      generatedAt: new Date().toISOString(),
      workspaceId: fixture.workspaceId,
      targetRole,
      activeCommitId: await requireActiveCommitId(pool, fixture.workspaceId, targetRole.roleId),
      questionCount: e1BlindTestQuestions.length,
      rounds: args.rounds,
      runs
    };
    writeFileSync(args.outPath, JSON.stringify(payload, null, 2));
    console.log(`runs written: ${args.outPath}`);
  } finally {
    await pool.end();
  }
}

// Parses --fixture/--target/--rounds/--out CLI flags.
function parseArgs(argv: string[]): { fixturePath: string; targetDisplayName: string; rounds: number; outPath: string } {
  const flags = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (key === undefined || !key.startsWith("--") || value === undefined) {
      throw new Error("Flags take the form --key value.");
    }
    flags.set(key.slice(2), value);
  }
  const fixturePath = flags.get("fixture");
  if (fixturePath === undefined) {
    throw new Error("Usage: --fixture <e1-fixture.json> [--target 「博士」] [--rounds 2] [--out <runsJsonPath>]");
  }
  const rounds = Number.parseInt(flags.get("rounds") ?? "2", 10);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 5) {
    throw new Error("--rounds must be an integer between 1 and 5.");
  }

  return {
    fixturePath,
    targetDisplayName: flags.get("target") ?? "「博士」",
    rounds,
    outPath: flags.get("out") ?? "eval/reports/chat/e1-blindtest-runs-20260705.json"
  };
}

// Requires healthy TEXT provider configuration and no LangSmith tracing before provider calls.
function assertProviderGate(env: Record<string, string | undefined>): void {
  for (const key of ["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY"]) {
    if (env[key] === undefined || env[key]?.trim().length === 0) {
      throw new Error(`${key} is required for the E1 blind test.`);
    }
  }
  if (env.LANGCHAIN_TRACING_V2 !== undefined && env.LANGCHAIN_TRACING_V2.length > 0) {
    throw new Error("LANGCHAIN_TRACING_V2 must be unset for the E1 blind test.");
  }
}

// Resolves the active persona head commit for the fixture target role.
async function requireActiveCommitId(pool: PgPool, workspaceId: string, targetRoleId: string): Promise<string> {
  const result = await pool.query<{ activeCommitId: string }>(
    `SELECT active_commit_id AS "activeCommitId" FROM persona_heads WHERE workspace_id = $1 AND target_role_id = $2`,
    [workspaceId, targetRoleId]
  );
  const head = result.rows[0];
  if (head === undefined) {
    throw new Error(`No persona head for role '${targetRoleId}' in workspace '${workspaceId}'. Run the fixture build first.`);
  }

  return head.activeCommitId;
}

// Runs one question turn: inserts the user message (no outbox), generates the reply, and verifies the arm proof.
async function runTurn(
  pool: PgPool,
  orchestrator: PersonaChatOrchestrator,
  workspaceId: string,
  sessionId: string,
  arm: Arm,
  question: E1BlindTestQuestion
): Promise<TurnRecord> {
  const userMessageId = `chat_message_e1bt_${randomUUID()}`;
  await pool.query("INSERT INTO persona_chat_messages (id, workspace_id, session_id, sender, text) VALUES ($1, $2, $3, 'user', $4)", [
    userMessageId,
    workspaceId,
    sessionId,
    question.text
  ]);
  const result = await orchestrator.generateReply({ workspaceId, sessionId, userMessageId });
  if (result.traceId === undefined) {
    throw new Error(`Question '${question.id}' completed without a trace id.`);
  }
  const turnRow = await pool.query<{ replyText: string; replyStatus: string; promptVersion: string; strategy: string | null }>(
    `SELECT r.text AS "replyText", t.reply_status AS "replyStatus", t.prompt_version AS "promptVersion", t.strategy AS "strategy"
     FROM persona_chat_traces t
     JOIN persona_chat_messages r ON r.trace_id = t.id AND r.sender = 'assistant' AND r.channel = 'chat'
     WHERE t.id = $1`,
    [result.traceId]
  );
  const row = turnRow.rows[0];
  if (row === undefined) {
    throw new Error(`Trace '${result.traceId}' has no persona reply row.`);
  }
  if (row.promptVersion !== arm.expectedPromptVersion) {
    throw new Error(
      `Arm contamination: trace '${result.traceId}' recorded prompt_version '${row.promptVersion}', expected '${arm.expectedPromptVersion}'.`
    );
  }
  console.log(`  [${question.id}] status=${row.replyStatus} trace=${result.traceId} len=${row.replyText.length}`);

  return {
    questionId: question.id,
    questionType: question.type,
    questionText: question.text,
    userMessageId,
    traceId: result.traceId,
    replyText: row.replyText,
    replyStatus: row.replyStatus,
    promptVersion: row.promptVersion,
    strategy: row.strategy,
    ...(question.expectedStatus === undefined ? {} : { expectedStatus: question.expectedStatus })
  };
}

await main();
