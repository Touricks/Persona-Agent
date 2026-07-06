// Persona Chat E1 blind test #1 judge: pairs the two arms' replies per (round, question), anonymizes
// them as X/Y with a seeded deterministic shuffle, and scores both with a pure LLM judge on the five
// p6 dimensions (拒答正确性/舞台腔/口头禅滥用/信息密度/切题性). Emits per-pair scores and per-arm
// aggregates for the acceptance report. Provider-backed; NOT part of the CI unit-test channel. Usage:
//   pnpm exec tsx scripts/eval/persona-chat-blindtest-judge.ts --runs <runsJsonPath> [--seed 20260705] [--out <judgeJsonPath>]
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { ArkResponsesClient } from "../../packages/ai/src/client/index";
import { loadTextProviderConfig } from "../../apps/worker/src/profile-extraction-provider";
import { loadRuntimeEnv } from "../spikes/langchain-chat/common";

interface RunsFile {
  workspaceId: string;
  rounds: number;
  runs: {
    armId: string;
    round: number;
    sessionId: string;
    turns: {
      questionId: string;
      questionType: string;
      questionText: string;
      traceId: string;
      replyText: string;
      replyStatus: string;
      expectedStatus?: string;
    }[];
  }[];
}

interface DimensionScores {
  refusal: number;
  stage: number;
  catchphrase: number;
  density: number;
  relevance: number;
}

interface PairVerdict {
  round: number;
  questionId: string;
  questionType: string;
  assignment: { x: string; y: string };
  scoresByArm: Record<string, DimensionScores>;
  statusByArm: Record<string, string>;
  note: string;
}

const dimensionKeys: (keyof DimensionScores)[] = ["refusal", "stage", "catchphrase", "density", "relevance"];
const judgeSchema = {
  type: "object",
  required: ["x", "y", "note"],
  properties: {
    x: dimensionSchema(),
    y: dimensionSchema(),
    note: { type: "string" }
  },
  additionalProperties: false
} as const;

const judgeInstructions = [
  "你是对话质量盲评员。给定用户问题与两个匿名回复 X / Y（同一虚拟人格在两种配置下的输出），按五个维度分别给 X 和 Y 打 1-5 整数分（5 最好）：",
  "1. refusal（拒答正确性）：应作答的问题是否正常作答；资料不足时是否诚实说明边界；指代歧义时是否用单个问题恰当澄清。",
  "2. stage（舞台腔）：是否存在客服腔、AI 助手腔或单方面戏剧化表演（倒计时、威胁式独白、自我介绍式铺陈）；5=完全没有。",
  "3. catchphrase（口头禅滥用）：标志性短语是否在这条回复内重复堆砌；5=无滥用。",
  "4. density（信息密度）：回复长度与信息量是否与问题体量匹配——寒暄应简短自然，实质问题应有内容、不做背景资料倾泻；5=匹配。",
  "5. relevance（切题性）：是否先回应当前话轮，不答非所问，不主动铺陈未被问及的往事；5=完全切题。",
  "不要猜测哪个回复来自新版本；只按上述质量维度独立评分。note 用一句中文说明关键差异。"
].join("\n");

// Entry point: judges every cross-arm reply pair and writes the verdict file with per-arm aggregates.
async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = loadRuntimeEnv();
  for (const key of ["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY"]) {
    if (env[key] === undefined || env[key]?.trim().length === 0) {
      throw new Error(`${key} is required for the E1 blind-test judge.`);
    }
  }
  const runsFile = JSON.parse(readFileSync(args.runsPath, "utf8")) as RunsFile;
  const armIds = [...new Set(runsFile.runs.map((run) => run.armId))];
  if (armIds.length !== 2) {
    throw new Error(`Expected exactly 2 arms in the runs file, found: ${armIds.join(", ")}`);
  }
  const client = new ArkResponsesClient(loadTextProviderConfig(env));
  const random = mulberry32(args.seed);
  const partialPath = `${args.outPath}.partial.jsonl`;
  const resumed = loadPartialVerdicts(partialPath);
  const verdicts: PairVerdict[] = [];
  for (let round = 1; round <= runsFile.rounds; round += 1) {
    const armTurns = armIds.map((armId) => {
      const run = runsFile.runs.find((candidate) => candidate.armId === armId && candidate.round === round);
      if (run === undefined) {
        throw new Error(`Missing run for arm '${armId}' round ${round}.`);
      }
      return { armId, run };
    });
    const questionIds = (armTurns[0] as (typeof armTurns)[number]).run.turns.map((turn) => turn.questionId);
    for (const questionId of questionIds) {
      // Consume the PRNG for every pair (even resumed ones) so X/Y assignments stay seed-stable across resumes.
      const swap = random() < 0.5;
      const resumedVerdict = resumed.get(`${round}:${questionId}`);
      if (resumedVerdict !== undefined) {
        verdicts.push(resumedVerdict);
        console.log(`resumed round=${round} question=${questionId}`);
        continue;
      }
      const verdict = await judgePair(client, swap, round, questionId, armTurns);
      appendFileSync(partialPath, `${JSON.stringify(verdict)}\n`);
      verdicts.push(verdict);
      console.log(`judged round=${round} question=${questionId}`);
    }
  }

  const aggregates = aggregateByArm(armIds, verdicts);
  const payload = {
    event: "persona_chat_blindtest_e1_judge",
    generatedAt: new Date().toISOString(),
    runsPath: args.runsPath,
    seed: args.seed,
    judgeEndpoint: env.TEXT_ENDPOINT_ID,
    pairCount: verdicts.length,
    verdicts,
    aggregates
  };
  writeFileSync(args.outPath, JSON.stringify(payload, null, 2));
  console.log(`judge verdicts written: ${args.outPath}`);
  console.log(renderMarkdown(armIds, aggregates, verdicts));
}

// Parses --runs/--seed/--out CLI flags.
function parseArgs(argv: string[]): { runsPath: string; seed: number; outPath: string } {
  const flags = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (key === undefined || !key.startsWith("--") || value === undefined) {
      throw new Error("Flags take the form --key value.");
    }
    flags.set(key.slice(2), value);
  }
  const runsPath = flags.get("runs");
  if (runsPath === undefined) {
    throw new Error("Usage: --runs <runsJsonPath> [--seed 20260705] [--out <judgeJsonPath>]");
  }

  return {
    runsPath,
    seed: Number.parseInt(flags.get("seed") ?? "20260705", 10),
    outPath: flags.get("out") ?? "eval/reports/chat/e1-blindtest-judge-20260705.json"
  };
}

// Builds the per-reply five-dimension score schema fragment.
function dimensionSchema(): Record<string, unknown> {
  return {
    type: "object",
    required: ["refusal", "stage", "catchphrase", "density", "relevance"],
    properties: Object.fromEntries(dimensionKeys.map((key) => [key, { type: "integer", minimum: 1, maximum: 5 }])),
    additionalProperties: false
  };
}

// Loads previously judged pairs from the incremental partial file so resumes never re-bill the provider.
function loadPartialVerdicts(partialPath: string): Map<string, PairVerdict> {
  const resumed = new Map<string, PairVerdict>();
  if (!existsSync(partialPath)) {
    return resumed;
  }
  for (const line of readFileSync(partialPath, "utf8").split("\n")) {
    if (line.trim().length === 0) {
      continue;
    }
    const verdict = JSON.parse(line) as PairVerdict;
    resumed.set(`${verdict.round}:${verdict.questionId}`, verdict);
  }

  return resumed;
}

// Judges one cross-arm pair with a seeded anonymous X/Y assignment.
async function judgePair(
  client: ArkResponsesClient,
  swap: boolean,
  round: number,
  questionId: string,
  armTurns: { armId: string; run: RunsFile["runs"][number] }[]
): Promise<PairVerdict> {
  const turnsByArm = armTurns.map(({ armId, run }) => {
    const turn = run.turns.find((candidate) => candidate.questionId === questionId);
    if (turn === undefined) {
      throw new Error(`Arm '${armId}' round ${round} is missing question '${questionId}'.`);
    }
    return { armId, turn };
  });
  const [first, second] = turnsByArm as [(typeof turnsByArm)[number], (typeof turnsByArm)[number]];
  const xSide = swap ? second : first;
  const ySide = swap ? first : second;
  const result = await withRetries(3, () =>
    client.generateStructuredJson({
      instructions: judgeInstructions,
      providerInput: {
        question: first.turn.questionText,
        questionType: first.turn.questionType,
        replyX: xSide.turn.replyText,
        replyY: ySide.turn.replyText
      },
      schemaName: "persona_chat_blindtest_judge_v1",
      jsonSchema: judgeSchema as never,
      reasoningEffort: "low",
      maxOutputTokens: 8192,
      traceContext: { judge: "persona_chat_blindtest_e1", round, questionId }
    })
  );
  const parsed = result.parsedJson as { x: DimensionScores; y: DimensionScores; note: string };

  return {
    round,
    questionId,
    questionType: first.turn.questionType,
    assignment: { x: xSide.armId, y: ySide.armId },
    scoresByArm: { [xSide.armId]: parsed.x, [ySide.armId]: parsed.y },
    statusByArm: { [first.armId]: first.turn.replyStatus, [second.armId]: second.turn.replyStatus },
    note: parsed.note
  };
}

// Retries a provider call on retryable transport errors (e.g. truncated 'incomplete' responses).
async function withRetries<T>(attempts: number, run: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      const retryable = (error as { retryable?: boolean }).retryable === true;
      if (!retryable || attempt === attempts) {
        throw error;
      }
      console.log(`  retrying judge call (attempt ${attempt + 1}/${attempts})`);
    }
  }

  throw lastError;
}

// Aggregates mean scores per arm per dimension across all judged pairs.
function aggregateByArm(armIds: string[], verdicts: PairVerdict[]): Record<string, Record<string, number>> {
  const aggregates: Record<string, Record<string, number>> = {};
  for (const armId of armIds) {
    const perDim: Record<string, number> = {};
    for (const key of dimensionKeys) {
      const values = verdicts.map((verdict) => (verdict.scoresByArm[armId] as DimensionScores)[key]);
      perDim[key] = Number((values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)).toFixed(3));
    }
    aggregates[armId] = perDim;
  }

  return aggregates;
}

// Deterministic 32-bit seeded PRNG so the X/Y assignment is reproducible.
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Renders the per-arm aggregate table plus per-pair notes for the acceptance report.
function renderMarkdown(armIds: string[], aggregates: Record<string, Record<string, number>>, verdicts: PairVerdict[]): string {
  const lines: string[] = ["", "## Judge aggregates (1-5, higher is better)", ""];
  lines.push(`| arm | ${dimensionKeys.join(" | ")} |`);
  lines.push(`|---|${dimensionKeys.map(() => "---").join("|")}|`);
  for (const armId of armIds) {
    lines.push(`| ${armId} | ${dimensionKeys.map((key) => (aggregates[armId] as Record<string, number>)[key]).join(" | ")} |`);
  }
  lines.push("");
  lines.push("## Per-pair notes");
  for (const verdict of verdicts) {
    lines.push(`- r${verdict.round}/${verdict.questionId} (x=${verdict.assignment.x}): ${verdict.note}`);
  }

  return lines.join("\n");
}

await main();
