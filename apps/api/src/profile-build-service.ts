// Profile Build API service for queued build run creation and durable queue intent.
import {
  profileBuildDomainMetadataMap,
  profileBuildExplainabilityStepNames,
  profileBuildSectionStepNames,
  profileBuildStepMetadataMap,
  profileBuildRunListResponseSchema,
  profileBuildRunStatusResponseSchema,
  profileBuildRunConflictErrorCode,
  profileBuildWorkerUnavailableErrorCode,
  startProfileBuildResponseSchema,
  type ProfileBuildRunListResponse,
  type ProfileBuildRunStatusResponse,
  type ProfileBuildStep,
  type ProfileBuildStatusStepView,
  type StartProfileBuildRequest,
  type StartProfileBuildResponse
} from "@persona-memory/contracts";
import { ProfileBuildRepository, ProfileBuildRepositoryError, WorkerHeartbeatRepository } from "@persona-memory/db";
import { ApiError } from "./errors";

// Queue name matched by the health gate and the queued/lease reconcile watchdog.
const profileBuildQueueName = "profile-build";

export interface ProfileBuildServiceDependencies {
  profileBuildRepository: ProfileBuildRepository;
  workerHeartbeatRepository: WorkerHeartbeatRepository;
  // Task 086 D9: caller-injected Q1/Q2 queued timeout and heartbeat freshness window (ms).
  queuedTimeoutMs: number;
  heartbeatFreshnessMs: number;
}

export class ProfileBuildService {
  private readonly profileBuildRepository: ProfileBuildRepository;
  private readonly workerHeartbeatRepository: WorkerHeartbeatRepository;
  private readonly queuedTimeoutMs: number;
  private readonly heartbeatFreshnessMs: number;

  // Creates the profile build service with repository dependencies.
  constructor(dependencies: ProfileBuildServiceDependencies) {
    this.profileBuildRepository = dependencies.profileBuildRepository;
    this.workerHeartbeatRepository = dependencies.workerHeartbeatRepository;
    this.queuedTimeoutMs = dependencies.queuedTimeoutMs;
    this.heartbeatFreshnessMs = dependencies.heartbeatFreshnessMs;
  }

  // Starts a queued profile build run for a workspace.
  async startProfileBuild(workspaceId: string, request: StartProfileBuildRequest): Promise<StartProfileBuildResponse> {
    try {
      // Task 086 D1: inline reconcile first so a zombie run left by a dead worker is expired and its
      // single-flight lock released before the pre-check, then gate on worker liveness (D7).
      await this.profileBuildRepository.expireStalledProfileBuildRuns({
        queuedTimeoutMs: this.queuedTimeoutMs,
        heartbeatFreshnessMs: this.heartbeatFreshnessMs
      });
      const workerHealthy = await this.workerHeartbeatRepository.isWorkerQueueHealthy({
        queueName: profileBuildQueueName,
        freshnessMs: this.heartbeatFreshnessMs
      });
      if (!workerHealthy) {
        throw new ApiError(
          503,
          profileBuildWorkerUnavailableErrorCode,
          "Profile build worker is not running or unreachable. Start the worker and retry."
        );
      }

      const input = {
        workspaceId,
        sourceDocumentIds: request.sourceDocumentIds,
        targetRoleIds: request.targetRoleIds,
        contextRoleIds: request.contextRoleIds ?? [],
        otherRoleIds: request.otherRoleIds ?? [],
        policyVersion: request.policyVersion,
        promptVersion: request.promptVersion
      };
      const result = await this.profileBuildRepository.startProfileBuild(
        request.modelRef === undefined ? input : { ...input, modelRef: request.modelRef }
      );

      return startProfileBuildResponseSchema.parse(result);
    } catch (error) {
      throw mapProfileBuildServiceError(error);
    }
  }

  // Supplies the Profile Build page's own recent-run read without routing through the retired Trace
  // Console overview. It is limited to business workflow state and does not join provider trace data.
  async listProfileBuildRuns(workspaceId: string, limit?: number): Promise<ProfileBuildRunListResponse> {
    try {
      return profileBuildRunListResponseSchema.parse({
        runs: await this.profileBuildRepository.listProfileBuildRuns(workspaceId, limit)
      });
    } catch (error) {
      throw mapProfileBuildServiceError(error);
    }
  }

  // Supplies only run progress facts for Profile Build. Model effective input/output stays exclusive to
  // canonical Trace and this endpoint deliberately has no provider-trace, Trace issue, or audit fields.
  async getProfileBuildRunStatus(workspaceId: string, profileBuildRunId: string): Promise<ProfileBuildRunStatusResponse> {
    try {
      const data = await this.profileBuildRepository.getProfileBuildRunStatus({ workspaceId, profileBuildRunId });
      return profileBuildRunStatusResponseSchema.parse({
        run: data.run,
        stepViews: buildStatusStepViews(data.steps),
        domainProgress: profileBuildSectionOrder.map((section) => {
          const summaries = data.candidateSummaries.filter((summary) => summary.section === section);
          const candidateCount = summaries.reduce((total, summary) => total + summary.totalCount, 0);
          return {
            section,
            label: profileBuildDomainMetadataMap[section].label,
            status: candidateCount > 0 ? "recorded" : "not_started",
            candidateCount,
            verifiedCount: summaries.reduce((total, summary) => total + summary.acceptedCount, 0),
            rejectedCount: summaries.reduce((total, summary) => total + summary.rejectedCount, 0)
          };
        })
      });
    } catch (error) {
      throw mapProfileBuildServiceError(error);
    }
  }
}

const profileBuildSectionOrder = [
  "role_profile",
  "dialogue_style",
  "decision_action",
  "relationship_memory",
  "topic_memory"
] as const;

const profileBuildTopLevelStepNames = profileBuildExplainabilityStepNames.filter(
  (stepName) => !profileBuildSectionStepNames.includes(stepName as (typeof profileBuildSectionStepNames)[number])
);

// Projects persisted business steps into the compact status-tree UI contract. The labels are workflow
// metadata, not legacy Trace data, and no provider payload is read to construct them.
function buildStatusStepViews(steps: readonly ProfileBuildStep[]): ProfileBuildStatusStepView[] {
  const persistedByName = new Map(steps.map((step) => [step.stepName, step]));
  return profileBuildTopLevelStepNames.map((stepName) => {
    const view = buildStatusStepView(persistedByName, stepName);
    return stepName === "extract_profile_patch"
      ? { ...view, children: profileBuildSectionStepNames.map((sectionStepName) => buildStatusStepView(persistedByName, sectionStepName)) }
      : view;
  });
}

function buildStatusStepView(
  persistedByName: ReadonlyMap<string, ProfileBuildStep>,
  stepName: (typeof profileBuildExplainabilityStepNames)[number]
): ProfileBuildStatusStepView {
  const metadata = profileBuildStepMetadataMap[stepName];
  const persisted = persistedByName.get(stepName);
  if (persisted === undefined) {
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
    status: persisted.status,
    hasPersistedRow: true,
    outputSummary: persisted.outputSummary,
    ...(persisted.errorSummary === undefined ? {} : { errorSummary: persisted.errorSummary }),
    ...(persisted.startedAt === undefined ? {} : { startedAt: persisted.startedAt }),
    ...(persisted.finishedAt === undefined ? {} : { finishedAt: persisted.finishedAt })
  };
}

// Maps profile build repository failures into typed API errors.
function mapProfileBuildServiceError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof ProfileBuildRepositoryError) {
    if (error.code === "WORKSPACE_NOT_FOUND" || error.code === "PROFILE_BUILD_RUN_NOT_FOUND") {
      return new ApiError(404, error.code, error.message);
    }

    if (error.code === "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT") {
      return new ApiError(409, profileBuildRunConflictErrorCode, error.message);
    }

    return new ApiError(400, error.code, error.message);
  }

  throw error;
}
