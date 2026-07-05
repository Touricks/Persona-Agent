// Extraction-quality evaluators over an assembled eval-report.json. Every function here is a pure,
// local report analysis: the only inputs are the report's buildCompletion.attempted denominator and
// the per-run / per-section candidateQuality accepted counts. No provider, Product API, DB, or
// embedding endpoint is ever called (unlike drift.ts, which reads the embedding endpoint).
//
// Report-label convention (documented here so it is not lost): metric outputs are tagged
// `extraction-fixed-baseline` (B4 fixed per-section channel) and `extraction-agentic` (B5 loop),
// deliberately NAMED rather than numbered so they never consume the evaluation module's reserved
// E3 (faithfulness) / E4 (A/B blind) slots — see evaluation_e1_e4_implementation_plan_v1.md.
//
// Self-calibration anchor (p3 roadmap §4 acceptance): re-running these evaluators over the E2
// history report 202607031350-e2baseline-drift must reproduce buildTotalLossRate = 0.40 and
// chatReadiness = 0.40 (the metrics must self-prove before they gate later phases).
import type { ProfileSection } from "@persona-memory/contracts";

// Canonical five profile domains, in the fixed order used across the report tables.
const profileSections: ProfileSection[] = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"];

// B5 recall guardrail: a candidate report must keep dataset-aggregate acceptedCount per section at
// or above 95% of the fixed baseline, else the kill criterion vetoes the agentic loop.
export const recallGateRatio = 0.95;

// Deliberately-named report labels for the extraction-quality metric family (never E3/E4 numbers).
export const extractionFixedBaselineLabel = "extraction-fixed-baseline";
export const extractionAgenticLabel = "extraction-agentic";

// Minimal structural view of an eval report consumed by these evaluators. A full EvalReport from
// @persona-memory/contracts/eval is structurally assignable to this shape, and so is a minimal
// inline fixture — which keeps the self-calibration test portable when eval/ (gitignored) is absent.
export interface ExtractionQualityReport {
  runs: ReadonlyArray<{ runId: string; roleKey: string }>;
  metrics: {
    buildCompletion: { attempted: number };
    candidateQuality: {
      runs: ReadonlyArray<ExtractionQualityCandidateRun>;
    };
  };
}

// One traced run's per-section accepted counts, as carried in metrics.candidateQuality.runs[].
export interface ExtractionQualityCandidateRun {
  runId: string;
  roleKey: string;
  totalCount: number;
  sections: ReadonlyArray<{ section: ProfileSection; acceptedCount: number }>;
}

// A ratio metric with its raw numerator/denominator and the attempted run ids behind the numerator.
export interface ExtractionRate {
  numerator: number;
  denominator: number;
  rate: number;
  runIds: string[];
}

// Per-section share of attempted runs that produced at least one accepted observation in that domain.
export interface ExtractionSectionCoverage {
  section: ProfileSection;
  coverage: ExtractionRate;
}

// Dataset-aggregate accepted-observation count for one section, with per-run breakdown and the 0.95
// recall floor a candidate report must clear (the aggregate number the B5 kill criterion compares).
export interface ExtractionSectionAcceptedCount {
  section: ProfileSection;
  acceptedCount: number;
  recallGateThreshold: number;
  perRun: ExtractionPerRunAcceptedCount[];
}

// One run's contribution to a section's accepted-observation aggregate.
export interface ExtractionPerRunAcceptedCount {
  runId: string;
  roleKey: string;
  acceptedCount: number;
}

// Full extraction-quality metric block for one report.
export interface ExtractionQualityMetrics {
  attempted: number;
  buildTotalLossRate: ExtractionRate;
  chatReadiness: ExtractionRate;
  sectionCoverage: ExtractionSectionCoverage[];
  perSectionAcceptedCount: {
    totalAcceptedCount: number;
    sections: ExtractionSectionAcceptedCount[];
  };
}

// Per-section outcome of comparing a candidate report's accepted aggregate against the baseline gate.
export interface ExtractionRecallGateSection {
  section: ProfileSection;
  baselineAcceptedCount: number;
  candidateAcceptedCount: number;
  gateThreshold: number;
  passed: boolean;
}

// Whole-report recall gate verdict (passes only when every section clears its 95% floor).
export interface ExtractionRecallGateResult {
  ratio: number;
  passed: boolean;
  sections: ExtractionRecallGateSection[];
}

// Computes the full extraction-quality metric block for one report against its attempted denominator.
export function analyzeExtractionQuality(report: ExtractionQualityReport): ExtractionQualityMetrics {
  const attempted = report.metrics.buildCompletion.attempted;
  const candidateByRunId = new Map(report.metrics.candidateQuality.runs.map((run) => [run.runId, run]));
  const universe = report.runs.map((run) => ({ runId: run.runId, roleKey: run.roleKey, candidate: candidateByRunId.get(run.runId) }));

  const perSections = profileSections.map((section) => finalizeSectionAcceptedCount(section, universe));
  return {
    attempted,
    buildTotalLossRate: computeBuildTotalLossRate(universe, attempted),
    chatReadiness: computeSectionCoverageRate("role_profile", universe, attempted),
    sectionCoverage: profileSections.map((section) => ({ section, coverage: computeSectionCoverageRate(section, universe, attempted) })),
    perSectionAcceptedCount: {
      totalAcceptedCount: perSections.reduce((total, section) => total + section.acceptedCount, 0),
      sections: perSections
    }
  };
}

// Compares a candidate report's per-section accepted aggregate to the baseline's 95% recall floor.
export function evaluateRecallGate(baseline: ExtractionQualityMetrics, candidate: ExtractionQualityMetrics): ExtractionRecallGateResult {
  const candidateBySection = new Map(candidate.perSectionAcceptedCount.sections.map((section) => [section.section, section.acceptedCount]));
  const sections = baseline.perSectionAcceptedCount.sections.map((baselineSection) => {
    const candidateAcceptedCount = candidateBySection.get(baselineSection.section) ?? 0;
    const gateThreshold = round(baselineSection.acceptedCount * recallGateRatio);
    return {
      section: baselineSection.section,
      baselineAcceptedCount: baselineSection.acceptedCount,
      candidateAcceptedCount,
      gateThreshold,
      passed: candidateAcceptedCount >= gateThreshold
    };
  });
  return { ratio: recallGateRatio, passed: sections.every((section) => section.passed), sections };
}

// One entry of the attempted-run universe joined with its candidateQuality counts (undefined if the
// run produced no candidate trace at all — which still counts as a total loss).
interface RunUniverseEntry {
  runId: string;
  roleKey: string;
  candidate: ExtractionQualityCandidateRun | undefined;
}

// buildTotalLossRate: fraction of attempted runs that yielded zero candidates (total extraction loss);
// a missing candidate trace or a totalCount of 0 both count as loss.
function computeBuildTotalLossRate(universe: RunUniverseEntry[], attempted: number): ExtractionRate {
  const lossRunIds = universe.filter((entry) => (entry.candidate?.totalCount ?? 0) === 0).map((entry) => entry.runId);
  return rate(lossRunIds, attempted);
}

// Coverage rate for one section: attempted runs with acceptedCount > 0 in that domain over attempted.
// chatReadiness is this rate for role_profile (a persona is chat-ready only with a non-empty profile).
function computeSectionCoverageRate(section: ProfileSection, universe: RunUniverseEntry[], attempted: number): ExtractionRate {
  const coveredRunIds = universe.filter((entry) => sectionAcceptedCount(entry.candidate, section) > 0).map((entry) => entry.runId);
  return rate(coveredRunIds, attempted);
}

// Aggregates one section's accepted-observation count across the whole attempted universe.
function finalizeSectionAcceptedCount(section: ProfileSection, universe: RunUniverseEntry[]): ExtractionSectionAcceptedCount {
  const perRun = universe.map((entry) => ({ runId: entry.runId, roleKey: entry.roleKey, acceptedCount: sectionAcceptedCount(entry.candidate, section) }));
  const acceptedCount = perRun.reduce((total, run) => total + run.acceptedCount, 0);
  return { section, acceptedCount, recallGateThreshold: round(acceptedCount * recallGateRatio), perRun };
}

// Reads one run's accepted-observation count for a section, treating a missing run or section as 0.
function sectionAcceptedCount(candidate: ExtractionQualityCandidateRun | undefined, section: ProfileSection): number {
  return candidate?.sections.find((entry) => entry.section === section)?.acceptedCount ?? 0;
}

// Renders the readable extraction-quality table (headline rates, per-section coverage, per-section
// accepted aggregate with its 95% gate, and an optional recall-gate comparison against a baseline).
export function renderExtractionQualityMarkdown(input: {
  reportId: string;
  metrics: ExtractionQualityMetrics;
  label?: string;
  recallGate?: { baselineReportId: string; result: ExtractionRecallGateResult };
}): string {
  const { metrics } = input;
  const lines = [
    `# Extraction quality — ${input.reportId}`,
    "",
    `- label: ${input.label ?? "(unlabeled; use extraction-fixed-baseline / extraction-agentic — never E3/E4)"}`,
    `- attempted: ${metrics.attempted}`,
    `- buildTotalLossRate: ${percent(metrics.buildTotalLossRate.rate)} (${metrics.buildTotalLossRate.numerator}/${metrics.buildTotalLossRate.denominator})`,
    `- chatReadiness: ${percent(metrics.chatReadiness.rate)} (${metrics.chatReadiness.numerator}/${metrics.chatReadiness.denominator})`,
    "",
    "## Section coverage (accepted>0 runs / attempted)",
    "",
    "| section | coverage | covered/attempted |",
    "|---|---:|---:|",
    ...metrics.sectionCoverage.map(
      (entry) => `| ${entry.section} | ${percent(entry.coverage.rate)} | ${entry.coverage.numerator}/${entry.coverage.denominator} |`
    ),
    "",
    "## Per-section accepted count (dataset aggregate)",
    "",
    `total accepted observations: ${metrics.perSectionAcceptedCount.totalAcceptedCount}`,
    "",
    "| section | acceptedCount | 95% recall gate |",
    "|---|---:|---:|",
    ...metrics.perSectionAcceptedCount.sections.map(
      (section) => `| ${section.section} | ${section.acceptedCount} | ${section.recallGateThreshold} |`
    ),
    "",
    ...(input.recallGate === undefined ? [] : renderRecallGate(input.recallGate.baselineReportId, input.recallGate.result))
  ];
  return lines.join("\n");
}

// Renders the recall-gate section comparing a candidate report's accepted aggregate to the baseline.
function renderRecallGate(baselineReportId: string, result: ExtractionRecallGateResult): string[] {
  return [
    `## Recall gate vs ${baselineReportId} (candidate ≥ ${percent(result.ratio)} of baseline)`,
    "",
    `verdict: ${result.passed ? "PASS" : "FAIL"}`,
    "",
    "| section | baseline | candidate | gate | pass |",
    "|---|---:|---:|---:|---|",
    ...result.sections.map(
      (section) => `| ${section.section} | ${section.baselineAcceptedCount} | ${section.candidateAcceptedCount} | ${section.gateThreshold} | ${section.passed ? "✓" : "✗"} |`
    ),
    ""
  ];
}

// Formats a rate as a one-decimal percentage (matches the drift summary formatting).
function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

// Builds a ratio metric from a set of matching run ids over the attempted denominator.
function rate(runIds: string[], attempted: number): ExtractionRate {
  return { numerator: runIds.length, denominator: attempted, rate: attempted === 0 ? 0 : round(runIds.length / attempted), runIds };
}

// Rounds report ratios to four decimals, matching the drift evaluator's precision.
function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}
