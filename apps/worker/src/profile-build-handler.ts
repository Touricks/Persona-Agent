// Profile Build worker orchestrator for extraction, verification, merge, version, retention, and trace phases.
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  type MarkProfileBuildStartedResult,
  type VerifyProfileExtractionCandidatesResult
} from "@persona-memory/db";
import { startProfileBuildTaskSchema, type QueueTask } from "@persona-memory/contracts/queue";
import { WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";
import { runProfileExtraction, type RunProfileExtractionResult } from "./profile-extraction-service";
import type { ProfileExtractionProvider } from "./profile-extraction-provider";
import { runProfileMergeAndVersion, type RunProfileMergeAndVersionResult } from "./profile-merge-service";

export interface HandleProfileBuildTaskInput {
  provider: ProfileExtractionProvider;
  repository: ProfileBuildRepository;
  task: QueueTask;
}

export interface HandleProfileBuildTaskResult {
  extraction?: RunProfileExtractionResult;
  merge?: RunProfileMergeAndVersionResult;
  skippedReason?: "trace_already_finalized" | "verification_already_succeeded";
  started: MarkProfileBuildStartedResult;
  verification?: VerifyProfileExtractionCandidatesResult;
}

// Handles profile-build queue tasks by orchestrating durable Profile Build state.
export async function handleProfileBuildTask(input: HandleProfileBuildTaskInput): Promise<HandleProfileBuildTaskResult> {
  try {
    const task = startProfileBuildTaskSchema.parse(input.task);
    const started = await input.repository.markProfileBuildStarted({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId
    });
    const existingFinalTrace = await input.repository.getProfileBuildStep({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      stepName: "write_trace"
    });
    if (existingFinalTrace?.status === "succeeded") {
      return { started, skippedReason: "trace_already_finalized" };
    }

    const existingVerification = await input.repository.getProfileBuildStep({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      stepName: "verify_candidate_signals"
    });

    if (existingVerification?.status === "succeeded") {
      const merge = await runProfileMergeAndVersion({
        repository: input.repository,
        workspaceId: task.payload.workspaceId,
        profileBuildRunId: task.payload.profileBuildRunId
      });
      return { started, merge, skippedReason: "verification_already_succeeded" };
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
    const merge = await runProfileMergeAndVersion({
      repository: input.repository,
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId
    });

    return { started, extraction, verification, merge };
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
