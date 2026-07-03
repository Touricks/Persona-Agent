// Assembles eval-report.json and a human-readable summary.md from completed run records.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  evalReportSchema,
  type EvalDatasetManifest,
  type EvalProviderMode,
  type EvalReport,
  type EvalRunRecord
} from "@persona-memory/contracts/eval";

export interface AssembleReportInput {
  reportsRoot: string;
  reportId: string;
  generatedAt: string;
  manifest: EvalDatasetManifest;
  provider: EvalProviderMode;
  policyVersion: string;
  promptVersion: string;
  modelRef?: string;
  gitCommit?: string;
  runs: EvalRunRecord[];
}

// Validates, writes, and returns the aggregated report with build-completion metrics.
export function assembleEvalReport(input: AssembleReportInput): { report: EvalReport; reportDir: string } {
  const completed = input.runs.filter((run) => run.buildStatus === "completed").length;
  const completedNoDelta = input.runs.filter((run) => run.buildStatus === "completed_no_delta").length;
  const failed = input.runs.filter((run) => run.buildStatus === "failed" || run.buildStatus === "cancelled").length;

  const report = evalReportSchema.parse({
    reportId: input.reportId,
    generatedAt: input.generatedAt,
    dataset: {
      datasetId: input.manifest.datasetId,
      version: input.manifest.version,
      checksum: input.manifest.checksum
    },
    fingerprint: {
      provider: input.provider,
      policyVersion: input.policyVersion,
      promptVersion: input.promptVersion,
      ...(input.modelRef === undefined ? {} : { modelRef: input.modelRef }),
      ...(input.gitCommit === undefined ? {} : { gitCommit: input.gitCommit })
    },
    runs: input.runs,
    metrics: {
      buildCompletion: {
        attempted: input.runs.length,
        completed,
        completedNoDelta,
        failed
      }
    }
  });

  const reportDir = join(input.reportsRoot, input.reportId);
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(join(reportDir, "eval-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  writeFileSync(join(reportDir, "summary.md"), renderSummaryMarkdown(report), "utf8");
  return { report, reportDir };
}

// Renders the single-page human-readable summary for one report.
function renderSummaryMarkdown(report: EvalReport): string {
  const lines = [
    `# Eval Report ${report.reportId}`,
    "",
    `- generatedAt: ${report.generatedAt}`,
    `- dataset: ${report.dataset.datasetId}@${report.dataset.version} (checksum ${report.dataset.checksum.slice(0, 12)}…)`,
    `- provider: ${report.fingerprint.provider}`,
    `- policyVersion: ${report.fingerprint.policyVersion}`,
    `- promptVersion: ${report.fingerprint.promptVersion}`,
    ...(report.fingerprint.modelRef === undefined ? [] : [`- modelRef: ${report.fingerprint.modelRef}`]),
    ...(report.fingerprint.gitCommit === undefined ? [] : [`- gitCommit: ${report.fingerprint.gitCommit}`]),
    "",
    "## Build completion",
    "",
    `attempted ${report.metrics.buildCompletion.attempted} / completed ${report.metrics.buildCompletion.completed} / completed_no_delta ${report.metrics.buildCompletion.completedNoDelta} / failed ${report.metrics.buildCompletion.failed}`,
    "",
    "## Runs",
    "",
    "| runId | roleKey | buildStatus | wallClockMs | workspaceId |",
    "|---|---|---|---:|---|",
    ...report.runs.map(
      (run) =>
        `| ${run.runId} | ${run.roleKey} | ${run.buildStatus ?? "-"} | ${run.wallClockMs ?? "-"} | ${run.workspaceId ?? "-"} |`
    ),
    ""
  ];

  return lines.join("\n");
}
