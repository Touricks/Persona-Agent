// CLI entrypoint: `pnpm eval -- <command> [flags]` with manifest:generate and build suites.
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalProviderMode, EvalRunRecord } from "@persona-memory/contracts/eval";
import { EvalApiClient } from "./api-client";
import { generateDatasetManifest, loadDatasetManifest, verifyDatasetChecksum } from "./manifest";
import { runBuildPipeline } from "./pipeline-driver";
import { assembleEvalReport } from "./report";
import { RunStore } from "./run-store";

const defaultApiBaseUrl = "http://127.0.0.1:8787";
const defaultPolicyVersion = "persona-memory-v10-p0";
const defaultPromptVersion = "prompt.profile-build.p0";

// Parses argv into a command plus --key value flags; tolerates pnpm's leading "--" separators.
function parseArgs(argv: string[]): { command: string; flags: Map<string, string> } {
  const [command, ...rest] = argv.filter((token, index) => !(token === "--" && index < 2));
  if (command === undefined) {
    throw new Error("Usage: pnpm eval -- <manifest:generate|build> [--dataset <dir>] [flags]");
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
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "data/genshin-multisource");
  const datasetId = flags.get("dataset-id") ?? "genshin-multisource";
  const manifest = generateDatasetManifest({ datasetRoot, datasetId, generatedAt: new Date().toISOString() });
  console.log(`manifest written: ${join(datasetRoot, "dataset.manifest.json")}`);
  console.log(`files=${manifest.files.length} checksum=${manifest.checksum} roles=${manifest.roles.map((role) => role.roleKey).join(",") || "(none)"}`);
}

// build — run the import→binding→build→preview pipeline for selected roles, then assemble a report.
async function commandBuild(flags: Map<string, string>): Promise<void> {
  const repoRoot = findRepoRoot();
  const datasetRoot = resolveFromInvocation(flags.get("dataset") ?? "data/genshin-multisource");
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

  throw new Error(`Unknown command '${command}'. Available: manifest:generate, build.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
