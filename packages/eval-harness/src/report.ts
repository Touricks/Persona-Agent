// Assembles eval-report.json and a human-readable summary.md from completed run records.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  evalReportSchema,
  type EvalCandidateQualityMetrics,
  type EvalCandidateQualityRun,
  type EvalCandidateQualitySection,
  type EvalDatasetManifest,
  type EvalProviderMode,
  type EvalReport,
  type EvalRunRecord,
  type EvalTokenUsageMetrics
} from "@persona-memory/contracts/eval";
import type { ProfileSection } from "@persona-memory/contracts";
import {
  profileBuildRunStatusResponseSchema,
  type ProfileCandidateRejectionReason,
} from "@persona-memory/contracts/profile-build";

export interface AssembleReportInput {
  reportsRoot: string;
  runsRoot?: string;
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
  const candidateQuality = collectCandidateQuality(input.runs, input.runsRoot);
  const tokenUsage = collectTokenUsage(input.runs, input.runsRoot);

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
      },
      candidateQuality,
      tokenUsage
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
    "## Provider tokens",
    "",
    `traced runs ${report.metrics.tokenUsage.tracedRunCount} / model calls ${report.metrics.tokenUsage.traceCount} / total ${report.metrics.tokenUsage.totalTokens}`,
    "",
    `input ${report.metrics.tokenUsage.inputTokens} / cached input ${report.metrics.tokenUsage.cachedInputTokens} / output ${report.metrics.tokenUsage.outputTokens} / reasoning ${report.metrics.tokenUsage.reasoningTokens}`,
    "",
    "## Candidate quality",
    "",
    `traced runs ${report.metrics.candidateQuality.runCount} / candidates ${report.metrics.candidateQuality.acceptedCount}/${report.metrics.candidateQuality.totalCount} accepted / rejected ${report.metrics.candidateQuality.rejectedCount}`,
    "",
    "| section | total | accepted | rejected | rejection reasons |",
    "|---|---:|---:|---:|---|",
    ...report.metrics.candidateQuality.sections.map(
      (section) =>
        `| ${section.section} | ${section.totalCount} | ${section.acceptedCount} | ${section.rejectedCount} | ${formatRejectionReasons(section.rejectionReasons)} |`
    ),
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

const profileSections: ProfileSection[] = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"];

// Reads safe Profile Build status artifacts and aggregates candidate acceptance/rejection quality
// metrics. The retired Trace envelope carried individual candidates and provider content; this path
// intentionally keeps only durable per-section counts and therefore has no rejection-reason breakdown.
export function collectCandidateQuality(runs: EvalRunRecord[], runsRoot: string | undefined): EvalCandidateQualityMetrics {
  const runMetrics: EvalCandidateQualityRun[] = [];
  const aggregateSections = new Map<ProfileSection, MutableCandidateQualitySection>();
  for (const run of runs) {
    const buildStatus = loadProfileBuildStatus(runsRoot, run.runId);
    if (buildStatus === undefined) {
      continue;
    }

    const sections = summarizeStatusDomainProgress(buildStatus.domainProgress);
    const runMetric: EvalCandidateQualityRun = {
      runId: run.runId,
      roleKey: run.roleKey,
      totalCount: sections.reduce((total, section) => total + section.totalCount, 0),
      acceptedCount: sections.reduce((total, section) => total + section.acceptedCount, 0),
      rejectedCount: sections.reduce((total, section) => total + section.rejectedCount, 0),
      sections
    };
    runMetrics.push(runMetric);
    for (const section of sections) {
      addSection(aggregateSections, section);
    }
  }

  const sections = finalizeSections(aggregateSections);
  return {
    runCount: runMetrics.length,
    totalCount: runMetrics.reduce((total, run) => total + run.totalCount, 0),
    acceptedCount: runMetrics.reduce((total, run) => total + run.acceptedCount, 0),
    rejectedCount: runMetrics.reduce((total, run) => total + run.rejectedCount, 0),
    sections,
    runs: runMetrics
  };
}

// Reads canonical model-call metadata artifacts and aggregates provider token usage for cost reporting.
// The metadata is scoped in the API client to the Profile Build run and contains no effective input/output.
export function collectTokenUsage(runs: EvalRunRecord[], runsRoot: string | undefined): EvalTokenUsageMetrics {
  const totals: EvalTokenUsageMetrics = {
    tracedRunCount: 0,
    traceCount: 0,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0
  };

  for (const run of runs) {
    const modelCalls = loadProfileBuildModelCallUsages(runsRoot, run.runId);
    if (modelCalls === undefined) {
      continue;
    }

    totals.tracedRunCount += 1;
    totals.traceCount += modelCalls.length;
    for (const usage of modelCalls) {
      totals.inputTokens += usage.inputTokens;
      totals.cachedInputTokens += usage.cachedInputTokens;
      totals.outputTokens += usage.outputTokens;
      totals.reasoningTokens += usage.reasoningTokens;
      totals.totalTokens += usage.totalTokens;
    }
  }

  return totals;
}

// Loads one terminal Profile Build status artifact when it exists. It is a narrow business DTO, not a
// fallback Trace response, and validates that the run artifact still matches the public status contract.
function loadProfileBuildStatus(
  runsRoot: string | undefined,
  runId: string
): ReturnType<typeof profileBuildRunStatusResponseSchema.parse> | undefined {
  if (runsRoot === undefined) {
    return undefined;
  }

  const statusPath = join(runsRoot, runId, "profile-build-status.json");
  if (!existsSync(statusPath)) {
    return undefined;
  }

  return profileBuildRunStatusResponseSchema.parse(JSON.parse(readFileSync(statusPath, "utf8")));
}

interface TraceTokenUsage {
  cachedInputTokens: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

// Loads normalized token usage rows from one run's canonical model-call metadata artifact. The stored
// list was already origin-scoped by EvalApiClient and must never be substituted with a retired provider sink.
function loadProfileBuildModelCallUsages(runsRoot: string | undefined, runId: string): TraceTokenUsage[] | undefined {
  if (runsRoot === undefined) {
    return undefined;
  }

  const modelCallsPath = join(runsRoot, runId, "profile-build-model-calls.json");
  if (!existsSync(modelCallsPath)) {
    return undefined;
  }

  const modelCalls = JSON.parse(readFileSync(modelCallsPath, "utf8")) as Array<{ tokenUsage?: Record<string, unknown> }>;
  return modelCalls.flatMap((modelCall) => {
    if (modelCall.tokenUsage === undefined) {
      return [];
    }

    return [normalizeTokenUsage(modelCall.tokenUsage)];
  });
}

// Converts provider token usage variants into report-stable integer fields.
function normalizeTokenUsage(usage: Record<string, unknown>): TraceTokenUsage {
  const inputDetails = readRecord(usage.input_tokens_details) ?? readRecord(usage.inputTokensDetails);
  const outputDetails = readRecord(usage.output_tokens_details) ?? readRecord(usage.outputTokensDetails);
  return {
    inputTokens: readInt(usage.input_tokens) ?? readInt(usage.inputTokens) ?? 0,
    cachedInputTokens: readInt(inputDetails?.cached_tokens) ?? readInt(inputDetails?.cachedTokens) ?? readInt(usage.cachedInputTokens) ?? 0,
    outputTokens: readInt(usage.output_tokens) ?? readInt(usage.outputTokens) ?? 0,
    reasoningTokens: readInt(outputDetails?.reasoning_tokens) ?? readInt(outputDetails?.reasoningTokens) ?? readInt(usage.reasoningTokens) ?? 0,
    totalTokens: readInt(usage.total_tokens) ?? readInt(usage.totalTokens) ?? 0
  };
}

// Returns an object record when the unknown value is a non-array object.
function readRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, unknown>;
}

// Returns a non-negative integer token count when present and finite.
function readInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : undefined;
}

// Aggregates possibly repeated target-role summaries into one per-section metric list.
function summarizeStatusDomainProgress(
  progress: ReadonlyArray<{ section: ProfileSection; candidateCount: number; verifiedCount: number; rejectedCount: number }>
): EvalCandidateQualitySection[] {
  const bySection = new Map<ProfileSection, MutableCandidateQualitySection>();
  for (const summary of progress) {
    addSection(bySection, {
      section: summary.section,
      totalCount: summary.candidateCount,
      acceptedCount: summary.verifiedCount,
      rejectedCount: summary.rejectedCount,
      rejectionReasons: []
    });
  }

  return finalizeSections(bySection);
}

interface MutableCandidateQualitySection {
  acceptedCount: number;
  reasons: Map<ProfileCandidateRejectionReason, number>;
  rejectedCount: number;
  section: ProfileSection;
  totalCount: number;
}

// Adds one section summary into a mutable aggregate.
function addSection(target: Map<ProfileSection, MutableCandidateQualitySection>, source: EvalCandidateQualitySection): void {
  const existing =
    target.get(source.section) ??
    ({
      section: source.section,
      totalCount: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      reasons: new Map<ProfileCandidateRejectionReason, number>()
    } satisfies MutableCandidateQualitySection);
  existing.totalCount += source.totalCount;
  existing.acceptedCount += source.acceptedCount;
  existing.rejectedCount += source.rejectedCount;
  for (const reason of source.rejectionReasons) {
    existing.reasons.set(reason.reason, (existing.reasons.get(reason.reason) ?? 0) + reason.count);
  }
  target.set(source.section, existing);
}

// Converts mutable aggregates into sorted report sections.
function finalizeSections(sections: Map<ProfileSection, MutableCandidateQualitySection>): EvalCandidateQualitySection[] {
  return profileSections.flatMap((section) => {
    const value = sections.get(section);
    if (value === undefined) {
      return [];
    }

    return [
      {
        section,
        totalCount: value.totalCount,
        acceptedCount: value.acceptedCount,
        rejectedCount: value.rejectedCount,
        rejectionReasons: [...value.reasons.entries()]
          .map(([reason, count]) => ({ reason, count }))
          .sort((left, right) => left.reason.localeCompare(right.reason))
      }
    ];
  });
}

// Formats rejection reason counts for the markdown summary.
function formatRejectionReasons(reasons: EvalCandidateQualitySection["rejectionReasons"]): string {
  return reasons.length === 0 ? "-" : reasons.map((reason) => `${reason.reason}:${reason.count}`).join(", ");
}
