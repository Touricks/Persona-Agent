// CLI entrypoint: `pnpm eval -- <command> [flags]` with manifest:generate, build, drift-analyze,
// extraction-quality (pure local report re-analysis), and the human-in-the-loop calibration:pack /
// calibration:score commands.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evalReportSchema, type EvalProviderMode, type EvalReport, type EvalRunRecord } from "@persona-memory/contracts/eval";
import { EvalApiClient } from "./api-client";
import {
  agreementAtThreshold,
  buildCalibrationResult,
  calibrationAgreementGate,
  calibrationPairRecordSchema,
  calibrationResultSchema,
  calibrationResultToDriftBlock,
  parsePackAnnotations,
  renderCalibrationPackMarkdown,
  sampleCalibrationPairs,
  searchBestThreshold,
  type CalibrationPairRecord,
  type CalibrationResult
} from "./calibration";
import { EmbeddingClient, requireEmbeddingEnv } from "./embedding-client";
import {
  analyzeProfileBuildDrift,
  collectDriftAlignedPairs,
  createEmbeddingScorer,
  createLocalNgramScorer,
  localNgramMethod,
  type DriftSimilarityScorer
} from "./evaluators/drift";
import {
  analyzeExtractionQuality,
  evaluateRecallGate,
  renderExtractionQualityMarkdown
} from "./evaluators/extraction-quality";
import { runDedupCheck } from "./dedup-check";
import { generateDatasetManifest, loadDatasetManifest, verifyDatasetChecksum } from "./manifest";
import { runBuildPipeline } from "./pipeline-driver";
import { assembleEvalReport, collectCandidateQuality, collectTokenUsage } from "./report";
import { RunStore } from "./run-store";

const defaultApiBaseUrl = "http://127.0.0.1:8787";
const defaultPolicyVersion = "persona-memory-v10-p0";
const defaultPromptVersion = "profile-extract-section-v2";

// Parses argv into a command plus --key value flags; tolerates pnpm's leading "--" separators.
function parseArgs(argv: string[]): { command: string; flags: Map<string, string> } {
  const [command, ...rest] = argv.filter((token, index) => !(token === "--" && index < 2));
  if (command === undefined) {
    throw new Error(
      "Usage: pnpm eval -- <manifest:generate|build|drift-analyze|extraction-quality|calibration:pack|calibration:score> [--dataset <dir>] [flags]"
    );
  }
  const flags = new Map<string, string>();
  for (let index = 0; index < rest.length; index += 2) {
    const key = rest[index];
    const value = rest[index + 1];
    if (key === undefined || !key.startsWith("--") || value === undefined) {
      throw new Error(`Invalid flag pair near '${key ?? ""}'. Flags take the form --key value.`);
    }
    flags.set(key.slice(2), value);
  }

  return { command, flags };
}

// Resolves a possibly relative path against the invocation directory (pnpm INIT_CWD).
function resolveFromInvocation(path: string): string {
  const base = process.env.INIT_CWD ?? process.cwd();
  return isAbsolute(path) ? path : resolve(base, path);
}

// Walks upward from this module to the pnpm workspace root.
function findRepoRoot(): string {
  let current = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 10; depth += 1) {
    if (existsSync(join(current, "pnpm-workspace.yaml"))) {
      return current;
    }
    current = dirname(current);
  }

  throw new Error("Could not locate pnpm workspace root from eval-harness.");
}

// Best-effort short git commit for the report fingerprint.
function currentGitCommit(repoRoot: string): string | undefined {
  try {
    return execSync("git rev-parse --short HEAD", { cwd: repoRoot, encoding: "utf8" }).trim();
  } catch {
    return undefined;
  }
}

// Runs the external provider gate; real-provider suites must not start when the provider is unhealthy.
function runProviderGate(repoRoot: string): void {
  try {
    execSync("pnpm local:provider:check", { cwd: repoRoot, stdio: "pipe" });
  } catch (error) {
    throw new Error(
      "External provider gate failed (pnpm local:provider:check). Fix provider configuration before real-provider eval runs.",
      { cause: error }
    );
  }
}

// Timestamp token (YYYYMMDDHHmm) for report ids.
function timestampToken(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}${pad(date.getMinutes())}`;
}

// manifest:generate — rescan sources, refresh hashes, preserve hand-edited manifest sections.
function commandManifestGenerate(flags: Map<string, string>): void {
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "eval/data/genshin-multisource");
  const datasetId = flags.get("dataset-id") ?? "genshin-multisource";
  const manifest = generateDatasetManifest({ datasetRoot, datasetId, generatedAt: new Date().toISOString() });
  console.log(`manifest written: ${join(datasetRoot, "dataset.manifest.json")}`);
  console.log(`files=${manifest.files.length} checksum=${manifest.checksum} roles=${manifest.roles.map((role) => role.roleKey).join(",") || "(none)"}`);
}

// build — run the import→binding→build→preview pipeline for selected roles, then assemble a report.
async function commandBuild(flags: Map<string, string>): Promise<void> {
  const repoRoot = findRepoRoot();
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "eval/data/genshin-multisource");
  const provider = (flags.get("provider") ?? "real") as EvalProviderMode;
  const roles = (flags.get("roles") ?? "").split(",").map((value) => value.trim()).filter((value) => value.length > 0);
  const repeat = Number.parseInt(flags.get("repeat") ?? "1", 10);
  const tag = flags.get("tag") ?? timestampToken(new Date());
  const apiBaseUrl = flags.get("api") ?? defaultApiBaseUrl;
  const policyVersion = flags.get("policy-version") ?? defaultPolicyVersion;
  const promptVersion = flags.get("prompt-version") ?? defaultPromptVersion;
  const modelRef = flags.get("model-ref");
  const runsRoot = resolveFromInvocation(flags.get("runs-root") ?? "eval/runs");
  const reportsRoot = resolveFromInvocation(flags.get("reports-root") ?? "eval/reports");

  if (roles.length === 0) {
    throw new Error("build requires --roles <roleKey[,roleKey...]> matching manifest roles.");
  }
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 20) {
    throw new Error("--repeat must be an integer between 1 and 20.");
  }
  if (provider === "fixture") {
    throw new Error(
      "fixture provider mode is not available yet: the deterministic fixture provider (quality_test_roadmap Phase 1) is not implemented. Use --provider real."
    );
  }

  const manifest = loadDatasetManifest(datasetRoot);
  verifyDatasetChecksum(datasetRoot, manifest);
  runProviderGate(repoRoot);

  const client = new EvalApiClient({ baseUrl: apiBaseUrl });
  if (!(await client.health())) {
    throw new Error(`Product API is not reachable at ${apiBaseUrl}. Start it with pnpm local:dev:start.`);
  }

  const records: EvalRunRecord[] = [];
  for (const roleKey of roles) {
    for (let seq = 1; seq <= repeat; seq += 1) {
      const runId = `${manifest.datasetId}-${roleKey}-${tag}-${seq}`;
      const store = new RunStore({ runsRoot, runId });
      console.log(`--- run ${runId} ---`);
      const record = await runBuildPipeline({
        client,
        store,
        manifest,
        datasetRoot,
        roleKey,
        runId,
        provider,
        apiBaseUrl,
        policyVersion,
        promptVersion,
        ...(modelRef === undefined ? {} : { modelRef }),
        log: (message) => console.log(`  ${message}`)
      });
      records.push(record);
      console.log(`  build status: ${record.buildStatus ?? "unknown"} (${record.wallClockMs ?? "?"}ms)`);
    }
  }

  const gitCommit = currentGitCommit(repoRoot);
  const { report, reportDir } = assembleEvalReport({
    reportsRoot,
    runsRoot,
    reportId: `${timestampToken(new Date())}-${manifest.datasetId}-build`,
    generatedAt: new Date().toISOString(),
    manifest,
    provider,
    policyVersion,
    promptVersion,
    ...(modelRef === undefined ? {} : { modelRef }),
    ...(gitCommit === undefined ? {} : { gitCommit }),
    runs: records
  });
  console.log(`report written: ${reportDir}`);
  console.log(
    `build completion: ${report.metrics.buildCompletion.completed}+${report.metrics.buildCompletion.completedNoDelta} ok / ${report.metrics.buildCompletion.failed} failed / ${report.metrics.buildCompletion.attempted} attempted`
  );
}

// Builds the drift similarity scorer for the --embedding flag; `on` requires configured
// EMBEDDING_* env and never falls back silently, `off` returns the not-quotable n-gram fallback.
function resolveDriftScorer(repoRoot: string, flags: Map<string, string>): DriftSimilarityScorer {
  const embeddingMode = flags.get("embedding") ?? "on";
  if (embeddingMode !== "on" && embeddingMode !== "off") {
    throw new Error("--embedding must be 'on' or 'off'.");
  }
  if (embeddingMode === "off") {
    return createLocalNgramScorer();
  }

  const config = requireEmbeddingEnv(repoRoot);
  const client = new EmbeddingClient({ config, cacheDir: join(repoRoot, "eval", "cache", "embeddings") });
  return createEmbeddingScorer(client);
}

// Parses the optional --content-threshold override (calibrated value from calibration:score).
function resolveContentThreshold(flags: Map<string, string>): number | undefined {
  const raw = flags.get("content-threshold");
  if (raw === undefined) {
    return undefined;
  }
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || value <= 0 || value >= 1) {
    throw new Error("--content-threshold must be a number in (0, 1).");
  }

  return value;
}

// Loads and validates a calibration-result.json produced by calibration:score.
function loadCalibrationResult(path: string): CalibrationResult {
  if (!existsSync(path)) {
    throw new Error(`Calibration result not found: ${path}`);
  }

  return calibrationResultSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}

// drift-analyze — compute E2 drift from already persisted run directories; only the embedding
// endpoint is called (cached), never the text provider or Product API.
async function commandDriftAnalyze(flags: Map<string, string>): Promise<void> {
  const repoRoot = findRepoRoot();
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "eval/data/genshin-multisource");
  const runsRoot = resolveFromInvocation(flags.get("runs-root") ?? "eval/runs");
  const reportsRoot = resolveFromInvocation(flags.get("reports-root") ?? "eval/reports");
  const tag = flags.get("tag");
  const roleFilter = new Set(
    (flags.get("roles") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0)
  );
  const manifest = loadDatasetManifest(datasetRoot);
  verifyDatasetChecksum(datasetRoot, manifest);
  const runs = loadRunRecordsForAnalysis(runsRoot, tag, roleFilter);
  if (runs.length < 2) {
    throw new Error("drift-analyze requires at least two run records after filtering.");
  }
  assertConsistentAnalysisFingerprint(runs);

  const scorer = resolveDriftScorer(repoRoot, flags);
  const calibrationPath = flags.get("calibration");
  const calibrationResult = calibrationPath === undefined ? undefined : loadCalibrationResult(resolveFromInvocation(calibrationPath));
  if (calibrationResult !== undefined && calibrationResult.method !== scorer.method) {
    throw new Error(
      `Calibration result method '${calibrationResult.method}' does not match the active scorer '${scorer.method}'; calibrate and analyze with the same method.`
    );
  }
  const contentThreshold = resolveContentThreshold(flags) ?? calibrationResult?.finalThreshold;

  const generatedAt = new Date().toISOString();
  const reportId = flags.get("report-id") ?? `${timestampToken(new Date())}-${manifest.datasetId}-drift`;
  const first = runs[0];
  if (first === undefined) {
    throw new Error("drift-analyze requires at least one run after filtering.");
  }
  const drift = await analyzeProfileBuildDrift({
    runsRoot,
    runs,
    scorer,
    ...(contentThreshold === undefined ? {} : { contentSimilarityThreshold: contentThreshold }),
    ...(calibrationResult === undefined ? {} : { calibration: calibrationResultToDriftBlock(calibrationResult) })
  });
  const completed = runs.filter((run) => run.buildStatus === "completed").length;
  const completedNoDelta = runs.filter((run) => run.buildStatus === "completed_no_delta").length;
  const failed = runs.filter((run) => run.buildStatus === "failed" || run.buildStatus === "cancelled").length;
  const gitCommit = currentGitCommit(repoRoot);
  const report = evalReportSchema.parse({
    reportId,
    generatedAt,
    dataset: {
      datasetId: manifest.datasetId,
      version: manifest.version,
      checksum: manifest.checksum
    },
    fingerprint: {
      provider: first.provider,
      policyVersion: first.policyVersion,
      promptVersion: first.promptVersion,
      ...(first.modelRef === undefined ? {} : { modelRef: first.modelRef }),
      ...(gitCommit === undefined ? {} : { gitCommit })
    },
    runs,
    metrics: {
      buildCompletion: {
        attempted: runs.length,
        completed,
        completedNoDelta,
        failed
      },
      candidateQuality: collectCandidateQuality(runs, runsRoot),
      tokenUsage: collectTokenUsage(runs, runsRoot),
      drift
    }
  });

  const baselinePath = flags.get("baseline");
  const baseline = baselinePath === undefined ? undefined : loadBaselineReport(resolveFromInvocation(baselinePath));

  const reportDir = join(reportsRoot, reportId);
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(join(reportDir, "eval-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  writeFileSync(join(reportDir, "summary.md"), renderDriftSummaryMarkdown(report, baseline), "utf8");
  console.log(`drift report written: ${reportDir}`);
  console.log(`drift analyzed runs=${runs.length} roles=${[...new Set(runs.map((run) => run.roleKey))].join(",")} method=${drift.method}`);
}

// extraction-quality — pure local re-analysis of an assembled eval-report.json: buildTotalLossRate,
// chatReadiness, per-domain sectionCoverage, and per-section acceptedCount aggregates (the B5 recall
// guardrail basis). No provider/API/DB/embedding call. --baseline adds the 95% recall-gate comparison.
function commandExtractionQuality(flags: Map<string, string>): void {
  const reportFlag = flags.get("report");
  if (reportFlag === undefined) {
    throw new Error("extraction-quality requires --report <eval/reports/<id> | eval-report.json>.");
  }
  const report = loadBaselineReport(resolveFromInvocation(reportFlag));
  const metrics = analyzeExtractionQuality(report);
  const label = flags.get("label");
  const baselineFlag = flags.get("baseline");
  const recallGate =
    baselineFlag === undefined
      ? undefined
      : (() => {
          const baselineReport = loadBaselineReport(resolveFromInvocation(baselineFlag));
          return { baselineReportId: baselineReport.reportId, result: evaluateRecallGate(analyzeExtractionQuality(baselineReport), metrics) };
        })();

  const format = flags.get("format") ?? "both";
  if (format !== "both" && format !== "table" && format !== "json") {
    throw new Error("--format must be 'both', 'table', or 'json'.");
  }
  if (format === "table" || format === "both") {
    console.log(renderExtractionQualityMarkdown({ reportId: report.reportId, metrics, ...(label === undefined ? {} : { label }), ...(recallGate === undefined ? {} : { recallGate }) }));
  }
  if (format === "json" || format === "both") {
    console.log(JSON.stringify({ reportId: report.reportId, ...(label === undefined ? {} : { label }), metrics, ...(recallGate === undefined ? {} : { recallGate }) }, null, 2));
  }
}

// calibration:pack — sample aligned block pairs into a blind human-annotation pack (T2 step 1).
async function commandCalibrationPack(flags: Map<string, string>): Promise<void> {
  const repoRoot = findRepoRoot();
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "eval/data/genshin-multisource");
  const runsRoot = resolveFromInvocation(flags.get("runs-root") ?? "eval/runs");
  const packsRoot = resolveFromInvocation(flags.get("packs-root") ?? "eval/calibration");
  const tag = flags.get("tag");
  const minPairs = Number.parseInt(flags.get("pairs") ?? "10", 10);
  if (!Number.isInteger(minPairs) || minPairs < 10) {
    throw new Error("--pairs must be an integer >= 10 (the calibration protocol minimum).");
  }
  const roleFilter = new Set(
    (flags.get("roles") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0)
  );
  const manifest = loadDatasetManifest(datasetRoot);
  verifyDatasetChecksum(datasetRoot, manifest);
  const runs = loadRunRecordsForAnalysis(runsRoot, tag, roleFilter);
  if (runs.length < 2) {
    throw new Error("calibration:pack requires at least two run records after filtering.");
  }
  assertConsistentAnalysisFingerprint(runs);

  const scorer = resolveDriftScorer(repoRoot, flags);
  const alignedPairs = await collectDriftAlignedPairs({ runsRoot, runs, scorer });
  const records = sampleCalibrationPairs(alignedPairs, minPairs);
  if (records.length < minPairs) {
    throw new Error(`Only ${records.length} distinct aligned pairs available; calibration needs >= ${minPairs}.`);
  }

  const generatedAt = new Date().toISOString();
  const packDir = join(packsRoot, timestampToken(new Date()));
  mkdirSync(packDir, { recursive: true });
  writeFileSync(join(packDir, "pack.md"), renderCalibrationPackMarkdown(records, generatedAt), "utf8");
  writeFileSync(
    join(packDir, "pairs.jsonl"),
    `${records.map((record) => JSON.stringify(record)).join("\n")}\n`,
    "utf8"
  );
  writeFileSync(
    join(packDir, "pack-meta.json"),
    `${JSON.stringify(
      {
        generatedAt,
        method: scorer.method,
        ...(scorer.embeddingEndpointId === undefined ? {} : { embeddingEndpointId: scorer.embeddingEndpointId }),
        initialThreshold: resolveContentThreshold(flags) ?? scorer.defaultContentThreshold,
        runCount: runs.length,
        alignedPairCount: alignedPairs.length,
        sampleCount: records.length
      },
      null,
      2
    )}\n`,
    "utf8"
  );
  console.log(`calibration pack written: ${packDir}`);
  console.log(`pairs=${records.length} (from ${alignedPairs.length} aligned) — hand pack.md to a human annotator; agents must not fill it.`);
}

// calibration:score — read human labels back, compute agreement, and search the threshold gate (T2 step 3).
function commandCalibrationScore(flags: Map<string, string>): void {
  const packDirFlag = flags.get("pack");
  const annotator = flags.get("annotator");
  if (packDirFlag === undefined || annotator === undefined) {
    throw new Error("calibration:score requires --pack <eval/calibration/<ts>> and --annotator <name>.");
  }
  const packDir = resolveFromInvocation(packDirFlag);
  const records: CalibrationPairRecord[] = readFileSync(join(packDir, "pairs.jsonl"), "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => calibrationPairRecordSchema.parse(JSON.parse(line)));
  const meta = JSON.parse(readFileSync(join(packDir, "pack-meta.json"), "utf8")) as {
    method: string;
    embeddingEndpointId?: string;
    initialThreshold: number;
  };
  const annotations = parsePackAnnotations(readFileSync(join(packDir, "pack.md"), "utf8"));
  const missing = records.filter((record) => !annotations.has(record.pairId)).map((record) => record.pairId);
  if (missing.length > 0) {
    throw new Error(`pack.md is missing manual labels for: ${missing.join(", ")}`);
  }

  const initialThreshold = resolveContentThreshold(flags) ?? meta.initialThreshold;
  const initialAgreement = { threshold: initialThreshold, agreementRate: agreementAtThreshold(records, annotations, initialThreshold) };
  const chosen = initialAgreement.agreementRate >= calibrationAgreementGate ? initialAgreement : searchBestThreshold(records, annotations, initialThreshold);
  const result = buildCalibrationResult({
    records,
    annotations,
    method: meta.method,
    ...(meta.embeddingEndpointId === undefined ? {} : { embeddingEndpointId: meta.embeddingEndpointId }),
    initialThreshold,
    finalThreshold: chosen.threshold,
    annotator,
    annotatedAt: new Date().toISOString()
  });
  writeFileSync(join(packDir, "calibration-result.json"), `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.log(`calibration result written: ${join(packDir, "calibration-result.json")}`);
  console.log(
    `initial threshold ${initialThreshold} agreement ${percent(initialAgreement.agreementRate)} → final threshold ${result.finalThreshold} agreement ${percent(result.agreementRate)} (gate ${percent(calibrationAgreementGate)})`
  );
  if (result.agreementRate < calibrationAgreementGate) {
    console.log(`WARNING: agreement below the ${percent(calibrationAgreementGate)} gate even after threshold search; irreconcilable pairs: ${(result.irreconcilable ?? []).join(", ")}`);
  } else if ((result.irreconcilable ?? []).length > 0) {
    console.log(`disagreeing pairs at final threshold: ${(result.irreconcilable ?? []).join(", ")}`);
  }
}

// Loads a prior drift eval-report.json for the summary's side-by-side comparison section.
function loadBaselineReport(path: string): EvalReport {
  const reportPath = path.endsWith(".json") ? path : join(path, "eval-report.json");
  if (!existsSync(reportPath)) {
    throw new Error(`Baseline report not found: ${reportPath}`);
  }

  return evalReportSchema.parse(JSON.parse(readFileSync(reportPath, "utf8")));
}

// Ensures drift analysis compares runs with the same provider, policy, prompt, and dataset checksum.
function assertConsistentAnalysisFingerprint(runs: EvalRunRecord[]): void {
  const first = runs[0];
  if (first === undefined) {
    throw new Error("drift-analyze requires at least one run after filtering.");
  }
  const mismatched = runs.find(
    (run) =>
      run.datasetChecksum !== first.datasetChecksum ||
      run.provider !== first.provider ||
      run.policyVersion !== first.policyVersion ||
      run.promptVersion !== first.promptVersion
  );
  if (mismatched !== undefined) {
    throw new Error(
      `drift-analyze requires consistent dataset/provider/policy/prompt fingerprints; '${mismatched.runId}' differs from '${first.runId}'.`
    );
  }
}

// Loads run records for local analysis, filtered by optional tag and role keys.
function loadRunRecordsForAnalysis(runsRoot: string, tag: string | undefined, roleFilter: Set<string>): EvalRunRecord[] {
  return readdirSync(runsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => tag === undefined || entry.name.includes(tag))
    .flatMap((entry) => {
      const recordPath = join(runsRoot, entry.name, "run-record.json");
      if (!existsSync(recordPath)) {
        return [];
      }

      const record = JSON.parse(readFileSync(recordPath, "utf8")) as EvalRunRecord;
      if (roleFilter.size > 0 && !roleFilter.has(record.roleKey)) {
        return [];
      }

      return [record];
    })
    .sort((left, right) => left.runId.localeCompare(right.runId));
}

// Renders a compact drift report summary table, flagging non-quotable fallback numbers and
// optionally appending a side-by-side comparison against a prior baseline drift report.
function renderDriftSummaryMarkdown(report: EvalReport, baseline?: EvalReport): string {
  const drift = report.metrics.drift;
  const isFallback = drift?.method === localNgramMethod;
  const calibration = drift?.calibration;
  const lines = [
    `# Eval Drift Report ${report.reportId}`,
    "",
    ...(isFallback
      ? [
          "> **警告：本报告由本地 char n-gram fallback 产出，内容漂移数字不得对外引用。**",
          "> char n-gram 对中文语义改写系统性失效（见 evaluation e1_e4 plan § 2.4）；请配置 EMBEDDING_* 后用 `--embedding on` 重跑。",
          ""
        ]
      : []),
    `- generatedAt: ${report.generatedAt}`,
    `- dataset: ${report.dataset.datasetId}@${report.dataset.version} (checksum ${report.dataset.checksum.slice(0, 12)}...)`,
    `- provider: ${report.fingerprint.provider}`,
    `- policyVersion: ${report.fingerprint.policyVersion}`,
    `- promptVersion: ${report.fingerprint.promptVersion}`,
    ...(report.fingerprint.gitCommit === undefined ? [] : [`- gitCommit: ${report.fingerprint.gitCommit}`]),
    ...(drift?.embeddingEndpointId === undefined ? [] : [`- embeddingEndpointId: ${drift.embeddingEndpointId}`]),
    "",
    "## Provider tokens",
    "",
    `traced runs ${report.metrics.tokenUsage.tracedRunCount} / provider traces ${report.metrics.tokenUsage.traceCount} / total ${report.metrics.tokenUsage.totalTokens}`,
    "",
    `input ${report.metrics.tokenUsage.inputTokens} / cached input ${report.metrics.tokenUsage.cachedInputTokens} / output ${report.metrics.tokenUsage.outputTokens} / reasoning ${report.metrics.tokenUsage.reasoningTokens}`,
    "",
    "## Drift",
    "",
    `method ${drift?.method ?? "-"} / content threshold ${drift?.contentSimilarityThreshold ?? "-"}`,
    "",
    "| role | section | runs | pairs | blocks | structure | content | evidence |",
    "|---|---|---:|---:|---|---:|---:|---:|",
    ...(drift?.sections ?? []).map(
      (section) =>
        `| ${section.roleKey} | ${section.section} | ${section.runCount} | ${section.pairCount} | ${section.blockCountRange[0]}-${section.blockCountRange[1]} | ${percent(section.structure.rate)} | ${percent(section.content.rate)} | ${percent(section.evidence.rate)} |`
    ),
    "",
    "## Calibration",
    "",
    calibration === undefined
      ? "no human calibration attached (pass --calibration <calibration-result.json> from calibration:score)"
      : `sampleCount ${calibration.sampleCount} / agreement ${percent(calibration.agreementRate)} / annotator ${calibration.annotator ?? "-"} / annotatedAt ${calibration.annotatedAt ?? "-"}`,
    "",
    "## Candidate quality",
    "",
    `candidates ${report.metrics.candidateQuality.acceptedCount}/${report.metrics.candidateQuality.totalCount} accepted / rejected ${report.metrics.candidateQuality.rejectedCount}`,
    "",
    ...(baseline === undefined ? [] : renderBaselineComparison(report, baseline))
  ];
  return lines.join("\n");
}

// Renders the side-by-side drift comparison against a prior baseline report (e.g. the n-gram run).
function renderBaselineComparison(report: EvalReport, baseline: EvalReport): string[] {
  const current = report.metrics.drift;
  const prior = baseline.metrics.drift;
  const priorBySectionKey = new Map((prior?.sections ?? []).map((section) => [`${section.roleKey}:${section.section}`, section]));
  return [
    `## Baseline comparison (${baseline.reportId})`,
    "",
    `current method ${current?.method ?? "-"} (threshold ${current?.contentSimilarityThreshold ?? "-"}) vs baseline method ${prior?.method ?? "-"} (threshold ${prior?.contentSimilarityThreshold ?? "-"})`,
    "",
    "| role | section | structure now/base | content now/base | evidence now/base |",
    "|---|---|---:|---:|---:|",
    ...(current?.sections ?? []).map((section) => {
      const base = priorBySectionKey.get(`${section.roleKey}:${section.section}`);
      const pair = (now: number, then: number | undefined): string => `${percent(now)} / ${then === undefined ? "-" : percent(then)}`;
      return `| ${section.roleKey} | ${section.section} | ${pair(section.structure.rate, base?.structure.rate)} | ${pair(section.content.rate, base?.content.rate)} | ${pair(section.evidence.rate, base?.evidence.rate)} |`;
    }),
    ""
  ];
}

// dedup-check — B3 acceptance scenario: same source imported twice must end completed_no_delta.
async function commandDedupCheck(flags: Map<string, string>): Promise<void> {
  const repoRoot = findRepoRoot();
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "eval/data/genshin-multisource");
  const roleKey = flags.get("role") ?? "";
  const apiBaseUrl = flags.get("api") ?? defaultApiBaseUrl;
  const policyVersion = flags.get("policy-version") ?? defaultPolicyVersion;
  const promptVersion = flags.get("prompt-version") ?? defaultPromptVersion;
  if (roleKey.length === 0) {
    throw new Error("dedup-check requires --role <roleKey> matching a manifest role.");
  }

  const manifest = loadDatasetManifest(datasetRoot);
  verifyDatasetChecksum(datasetRoot, manifest);
  runProviderGate(repoRoot);

  const client = new EvalApiClient({ baseUrl: apiBaseUrl });
  if (!(await client.health())) {
    throw new Error(`Product API is not reachable at ${apiBaseUrl}. Start it with pnpm local:dev:start.`);
  }

  const result = await runDedupCheck({
    client,
    manifest,
    datasetRoot,
    roleKey,
    policyVersion,
    promptVersion,
    log: (message) => console.log(message)
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.passed) {
    throw new Error("dedup-check failed: second identical import did not end completed_no_delta.");
  }
  console.log("dedup-check passed: second identical import completed_no_delta.");
}

// Formats a rate as a one-decimal percentage.
function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

// Dispatches the CLI command.
async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2));
  if (command === "manifest:generate") {
    commandManifestGenerate(flags);
    return;
  }
  if (command === "build") {
    await commandBuild(flags);
    return;
  }
  if (command === "dedup-check") {
    await commandDedupCheck(flags);
    return;
  }
  if (command === "drift-analyze") {
    await commandDriftAnalyze(flags);
    return;
  }
  if (command === "extraction-quality") {
    commandExtractionQuality(flags);
    return;
  }
  if (command === "calibration:pack") {
    await commandCalibrationPack(flags);
    return;
  }
  if (command === "calibration:score") {
    commandCalibrationScore(flags);
    return;
  }

  throw new Error(
    `Unknown command '${command}'. Available: manifest:generate, build, dedup-check, drift-analyze, extraction-quality, calibration:pack, calibration:score.`
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
