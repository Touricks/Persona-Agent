// Profile Build explainability adapters for persisted Trace Console detail rows.
import {
  profileBuildDomainMetadataMap,
  profileBuildExplainabilityStepNames,
  profileBuildStepMetadataMap,
  traceConsoleProfileBuildExplainabilityResponseSchema,
  type ProfileBuildExplainabilityStepName,
  type ProfileSection,
  type TraceConsoleProfileBuildDetailResponse,
  type TraceConsoleProfileBuildDomainProgress,
  type TraceConsoleProfileBuildExplainabilityResponse,
  type TraceConsoleProfileBuildStepView
} from "@persona-memory/contracts";

const profileBuildDomainSections: readonly ProfileSection[] = [
  "role_profile",
  "dialogue_style",
  "decision_action",
  "relationship_memory",
  "topic_memory"
];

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

// Expands persisted step rows into the seven logical Profile Build steps.
export function buildProfileBuildStepViews(detail: TraceConsoleProfileBuildDetailResponse): TraceConsoleProfileBuildStepView[] {
  const persistedStepsByName = new Map(detail.steps.map((step) => [step.stepName, step]));

  return profileBuildExplainabilityStepNames.map((stepName) => {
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
      stepName: stepName as ProfileBuildExplainabilityStepName,
      label: metadata.label,
      description: metadata.description,
      status: persistedStep.status,
      hasPersistedRow: true,
      outputSummary: persistedStep.outputSummary,
      ...(persistedStep.errorSummary === undefined ? {} : { errorSummary: persistedStep.errorSummary }),
      ...(persistedStep.startedAt === undefined ? {} : { startedAt: persistedStep.startedAt }),
      ...(persistedStep.finishedAt === undefined ? {} : { finishedAt: persistedStep.finishedAt })
    };
  });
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
