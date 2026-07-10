// Profile Build explainability adapters for persisted Trace Console detail rows.
import {
  profileBuildDomainMetadataMap,
  profileBuildExplainabilityStepNames,
  profileBuildSectionStepNames,
  profileBuildStepMetadataMap,
  traceConsoleProfileBuildExplainabilityResponseSchema,
  type ProfileBuildExplainabilityStepName,
  type ProfileSection,
  type TraceConsoleProfileBuildDetailResponse,
  type TraceConsoleProfileBuildDomainProgress,
  type TraceConsoleProfileBuildExplainabilityResponse,
  type TraceConsoleProfileBuildStepView,
  type TraceProfileBuildSummary,
  type WorkflowToolCall
} from "@persona-memory/contracts";

const profileBuildDomainSections: readonly ProfileSection[] = [
  "role_profile",
  "dialogue_style",
  "decision_action",
  "relationship_memory",
  "topic_memory"
];

const profileBuildDomainSectionSet: ReadonlySet<string> = new Set(profileBuildDomainSections);

const profileBuildSectionStepNameSet: ReadonlySet<string> = new Set(profileBuildSectionStepNames);

// Canonical top-level timeline step order: the flat explainability step names minus the five per-section
// extraction steps, which are nested under the `extract_profile_patch` rollup (D2). Seven entries.
export const profileBuildTopLevelStepNames = profileBuildExplainabilityStepNames.filter(
  (stepName) => !profileBuildSectionStepNameSet.has(stepName)
);

// Typed view of the per-section agent-run summary the worker persists inside a section step's
// `outputSummary.agentRunSummary` (B4/B5). The persisted `outputSummary` is a `z.record` passthrough,
// so this narrow shape is the only typed contract the Trace UI has for the agent runtime fields.
export interface ProfileBuildAgentRunSummaryView {
  strategy: "fixed" | "langchain";
  rounds: number;
  stopReason: string;
  fallbackReason?: string;
  section?: string;
  noEvidenceReasonRedactions?: number;
}

// One section-grouped bundle of per-section extraction toolcalls, ordered by observed loop seq.
export interface ProfileBuildToolCallSectionGroup {
  section: ProfileSection;
  label: string;
  toolCalls: WorkflowToolCall[];
}

// Result of splitting the flat workflow tool-call list into five per-section groups plus the
// non-section (skeleton) rows that keep the existing flat presentation.
export interface GroupedProfileBuildToolCalls {
  sectionGroups: ProfileBuildToolCallSectionGroup[];
  ungrouped: WorkflowToolCall[];
}

// Builds a UI-facing explainability response while preserving the persisted trace detail payload.
export function buildProfileBuildExplainabilityResponse(
  detail: TraceConsoleProfileBuildDetailResponse
): TraceConsoleProfileBuildExplainabilityResponse {
  return traceConsoleProfileBuildExplainabilityResponseSchema.parse({
    ...detail,
    stepViews: buildProfileBuildStepViews(detail),
    domainProgress: buildProfileBuildDomainProgress(detail)
  });
}

// Expands persisted step rows into the logical Profile Build steps: seven top-level steps, with the
// five per-domain extraction steps nested as `children` under the `extract_profile_patch` rollup (D2,
// surfaced as not_started until B4 produces them). Step-name coordinates are unchanged; only the tree
// shape differs from the previous flat projection.
export function buildProfileBuildStepViews(detail: TraceConsoleProfileBuildDetailResponse): TraceConsoleProfileBuildStepView[] {
  const persistedStepsByName = new Map(detail.steps.map((step) => [step.stepName, step]));

  const toStepView = (stepName: ProfileBuildExplainabilityStepName): TraceConsoleProfileBuildStepView => {
    const metadata = profileBuildStepMetadataMap[stepName];
    const persistedStep = persistedStepsByName.get(stepName);
    if (persistedStep === undefined) {
      return {
        stepName,
        label: metadata.label,
        description: metadata.description,
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      };
    }

    return {
      stepName,
      label: metadata.label,
      description: metadata.description,
      status: persistedStep.status,
      hasPersistedRow: true,
      outputSummary: persistedStep.outputSummary,
      ...(persistedStep.errorSummary === undefined ? {} : { errorSummary: persistedStep.errorSummary }),
      ...(persistedStep.startedAt === undefined ? {} : { startedAt: persistedStep.startedAt }),
      ...(persistedStep.finishedAt === undefined ? {} : { finishedAt: persistedStep.finishedAt })
    };
  };

  return profileBuildTopLevelStepNames.map((stepName) =>
    stepName === "extract_profile_patch"
      ? { ...toStepView(stepName), children: profileBuildSectionStepNames.map((sectionStepName) => toStepView(sectionStepName)) }
      : toStepView(stepName)
  );
}

// Aggregate n/5 progress over a rollup's section children: completed = succeeded count, total = child
// count. Accepts any status-bearing rows (persisted step views or the timeline's not_available empty
// rows), since only the succeeded count matters.
export function summarizeSectionStepProgress(children: readonly { status: string }[]): { completed: number; total: number } {
  return {
    completed: children.filter((child) => child.status === "succeeded").length,
    total: children.length
  };
}

// Builds five-domain progress from durable candidate summaries.
export function buildProfileBuildDomainProgress(
  detail: Pick<TraceConsoleProfileBuildDetailResponse, "candidateDetail">
): TraceConsoleProfileBuildDomainProgress[] {
  return profileBuildDomainSections.map((section) => ({
    section,
    label: profileBuildDomainMetadataMap[section].label,
    status: detail.candidateDetail.summaries.some((summary) => summary.section === section && summary.totalCount > 0) ? "recorded" : "not_started",
    candidateCount: detail.candidateDetail.summaries
      .filter((summary) => summary.section === section)
      .reduce((total, summary) => total + summary.totalCount, 0),
    verifiedCount: detail.candidateDetail.summaries
      .filter((summary) => summary.section === section)
      .reduce((total, summary) => total + summary.acceptedCount, 0),
    rejectedCount: detail.candidateDetail.summaries
      .filter((summary) => summary.section === section)
      .reduce((total, summary) => total + summary.rejectedCount, 0)
  }));
}

// Returns whether a build run should continue polling persisted state.
export function shouldPollProfileBuildRun(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]): boolean {
  return status === "queued" || status === "running";
}

// Selects the profileBuildRunId to resume polling for after a fresh mount/reload, when the latest
// run for this workspace is still queued or running; undefined otherwise. Assumes profileBuilds is
// already sorted newest-first (the Trace Console overview API orders by createdAt DESC).
export function selectResumableProfileBuildRunId(profileBuilds: readonly TraceProfileBuildSummary[]): string | undefined {
  const latest = profileBuilds[0];
  if (latest === undefined || !shouldPollProfileBuildRun(latest.status)) {
    return undefined;
  }

  return latest.profileBuildRunId;
}

// Selects the newest run for this workspace regardless of status, for the mount-restore path (D3), or
// undefined when there are no runs. Assumes profileBuilds is newest-first (overview orders by createdAt
// DESC). Unlike selectResumableProfileBuildRunId this does not gate on status: a terminal run is still
// restored so the reloaded page shows its read-only detail, while the poller stops after a single fetch
// (shouldPollProfileBuildRun is false for terminal statuses). The 409 conflict path keeps using the
// resumable selector, so the takeover semantics from 086 are unchanged.
export function selectLatestProfileBuildRunId(profileBuilds: readonly TraceProfileBuildSummary[]): string | undefined {
  return profileBuilds[0]?.profileBuildRunId;
}

// Narrows the untyped `outputSummary.agentRunSummary` record into a typed runtime view, or undefined
// when the step has no agent-run summary or the required strategy/rounds/stopReason fields are absent
// or the wrong type. Keeps every UI caller free of `any`-casts against the passthrough outputSummary.
export function selectAgentRunSummary(outputSummary: Record<string, unknown>): ProfileBuildAgentRunSummaryView | undefined {
  const raw = outputSummary.agentRunSummary;
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }

  const record = raw as Record<string, unknown>;
  const { strategy, rounds, stopReason } = record;
  if ((strategy !== "fixed" && strategy !== "langchain") || typeof rounds !== "number" || typeof stopReason !== "string") {
    return undefined;
  }

  return {
    strategy,
    rounds,
    stopReason,
    ...(typeof record.fallbackReason === "string" ? { fallbackReason: record.fallbackReason } : {}),
    ...(typeof record.section === "string" ? { section: record.section } : {}),
    ...(typeof record.noEvidenceReasonRedactions === "number" ? { noEvidenceReasonRedactions: record.noEvidenceReasonRedactions } : {})
  };
}

// Reads the top-level per-section extraction status (`extracted`/`empty_no_evidence`/`failed_*`) that
// the worker writes alongside the agent-run summary, or undefined when it is absent/non-string.
export function selectSectionStatus(outputSummary: Record<string, unknown>): string | undefined {
  const sectionStatus = outputSummary.sectionStatus;
  return typeof sectionStatus === "string" ? sectionStatus : undefined;
}

// Client-side warning threshold for a queued Profile Build run that has waited too long for worker
// execution. Deliberately below the API's 120s queued-timeout fail window so the page shows a soft
// warning before the run is auto-failed (the two thresholds are intentionally staggered).
export const profileBuildQueuedOverdueThresholdMs = 60_000;

// Returns whether a queued run has been waiting for worker execution beyond `thresholdMs`, measured
// from the server-owned `createdAt` (D8: not the browser's polling start) so resuming polling on an
// already-old still-queued run warns immediately instead of after another full threshold. Status
// gating is the caller's responsibility; an unparseable timestamp returns false.
export function isProfileBuildRunQueuedOverdue(
  createdAt: string,
  nowMs: number,
  thresholdMs: number = profileBuildQueuedOverdueThresholdMs
): boolean {
  const createdAtMs = Date.parse(createdAt);
  if (Number.isNaN(createdAtMs)) {
    return false;
  }

  return nowMs - createdAtMs >= thresholdMs;
}

// Reads the worker-written failure code from a run's passthrough `resultSummary.failureCode`, or
// undefined when absent/non-string. Lets the failed-run banner switch to a lifecycle-specific body
// (WORKER_UNAVAILABLE / RUN_LEASE_EXPIRED) without widening the run DTO.
export function selectRunFailureCode(resultSummary: Record<string, unknown>): string | undefined {
  const failureCode = resultSummary.failureCode;
  return typeof failureCode === "string" ? failureCode : undefined;
}

// Splits the flat workflow tool-call list into five per-section groups (observed order by loop seq)
// plus the non-section skeleton rows. A row is grouped when its idempotency key matches the append
// form `profile-build:{runId}:{section}:{seq}:{toolName}`, or (fallback) when its outputSummary.section
// names a valid profile domain. Section groups follow the canonical five-domain order.
export function groupProfileBuildToolCallsBySection(
  runId: string,
  toolCalls: readonly WorkflowToolCall[]
): GroupedProfileBuildToolCalls {
  const bySection = new Map<ProfileSection, { toolCall: WorkflowToolCall; seq: number }[]>();
  const ungrouped: WorkflowToolCall[] = [];

  toolCalls.forEach((toolCall, index) => {
    const coordinate = resolveToolCallSectionCoordinate(runId, toolCall, index);
    if (coordinate === undefined) {
      ungrouped.push(toolCall);
      return;
    }

    const entries = bySection.get(coordinate.section) ?? [];
    entries.push({ toolCall, seq: coordinate.seq });
    bySection.set(coordinate.section, entries);
  });

  const sectionGroups = profileBuildDomainSections
    .filter((section) => bySection.has(section))
    .map((section) => ({
      section,
      label: profileBuildDomainMetadataMap[section].label,
      toolCalls: [...(bySection.get(section) ?? [])].sort((left, right) => left.seq - right.seq).map((entry) => entry.toolCall)
    }));

  return { sectionGroups, ungrouped };
}

// Resolves the (section, seq) coordinate for one workflow tool call. Prefers the idempotency key
// (the authoritative source of the observed loop seq); falls back to outputSummary.section with the
// original array index as a deterministic ordering key when the key does not parse.
function resolveToolCallSectionCoordinate(
  runId: string,
  toolCall: WorkflowToolCall,
  fallbackSeq: number
): { section: ProfileSection; seq: number } | undefined {
  const keyCoordinate = parseSectionToolCallKey(runId, toolCall.idempotencyKey);
  if (keyCoordinate !== undefined) {
    return keyCoordinate;
  }

  const summarySection = readProfileSection(toolCall.outputSummary.section);
  return summarySection === undefined ? undefined : { section: summarySection, seq: fallbackSeq };
}

// Parses the append-form section toolcall key `profile-build:{runId}:{section}:{seq}:{toolName}` into
// its section and numeric seq, or undefined for the skeleton upsert form `profile-build:{runId}:{toolName}`.
function parseSectionToolCallKey(runId: string, idempotencyKey: string): { section: ProfileSection; seq: number } | undefined {
  const prefix = `profile-build:${runId}:`;
  if (!idempotencyKey.startsWith(prefix)) {
    return undefined;
  }

  const parts = idempotencyKey.slice(prefix.length).split(":");
  if (parts.length < 3) {
    return undefined;
  }

  const section = readProfileSection(parts[0]);
  const seqToken = parts[1];
  if (section === undefined || seqToken === undefined || !/^\d+$/u.test(seqToken)) {
    return undefined;
  }

  return { section, seq: Number(seqToken) };
}

// Type-guards an unknown value into a known profile domain section.
function readProfileSection(value: unknown): ProfileSection | undefined {
  return typeof value === "string" && profileBuildDomainSectionSet.has(value) ? (value as ProfileSection) : undefined;
}
