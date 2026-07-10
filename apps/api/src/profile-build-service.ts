// Profile Build API service for queued build run creation and durable queue intent.
import {
  profileBuildRunConflictErrorCode,
  profileBuildWorkerUnavailableErrorCode,
  startProfileBuildResponseSchema,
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
