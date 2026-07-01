// Profile Build worker orchestrator for start, extraction, and verification phases.
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  type MarkProfileBuildMergePendingResult,
  type MarkProfileBuildStartedResult,
  type VerifyProfileExtractionCandidatesResult
} from "@persona-memory/db";
import { startProfileBuildTaskSchema, type QueueTask } from "@persona-memory/contracts/queue";
import { WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";
import { runProfileExtraction, type RunProfileExtractionResult } from "./profile-extraction-service";
import type { ProfileExtractionProvider } from "./profile-extraction-provider";

export interface HandleProfileBuildTaskInput {
  provider: ProfileExtractionProvider;
  repository: ProfileBuildRepository;
  task: QueueTask;
}

export interface HandleProfileBuildTaskResult {
  extraction?: RunProfileExtractionResult;
  mergePending: MarkProfileBuildMergePendingResult;
  skippedReason?: "verification_already_succeeded";
  started: MarkProfileBuildStartedResult;
  verification?: VerifyProfileExtractionCandidatesResult;
}

const phase3MergePendingReason = "merge_profile_patch is pending Phase 4 merge policy implementation.";

// Handles profile-build queue tasks by orchestrating durable start, extraction, and verification state.
export async function handleProfileBuildTask(input: HandleProfileBuildTaskInput): Promise<HandleProfileBuildTaskResult> {
  try {
    const task = startProfileBuildTaskSchema.parse(input.task);
    const started = await input.repository.markProfileBuildStarted({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId
    });
    const existingVerification = await input.repository.getProfileBuildStep({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      stepName: "verify_candidate_signals"
    });

    if (existingVerification?.status === "succeeded") {
      const mergePending = await input.repository.markProfileBuildMergePending({
        workspaceId: task.payload.workspaceId,
        profileBuildRunId: task.payload.profileBuildRunId,
        reason: phase3MergePendingReason
      });
      return { started, mergePending, skippedReason: "verification_already_succeeded" };
    }

    const extraction = await runProfileExtraction({
      repository: input.repository,
      provider: input.provider,
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId
    });
    const verification = await input.repository.verifyProfileExtractionCandidates({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      signalSet: extraction.signalSet,
      providerTraceId: extraction.providerTrace.id
    });
    const mergePending = await input.repository.markProfileBuildMergePending({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      reason: phase3MergePendingReason
    });

    return { started, extraction, verification, mergePending };
  } catch (error) {
    if (error instanceof ProfileBuildRepositoryError) {
      throw new WorkerFinalInvariantError(error.message);
    }
    if (error instanceof Error && error.name === "ZodError") {
      throw new WorkerFinalValidationError(error.message);
    }

    throw error;
  }
}
