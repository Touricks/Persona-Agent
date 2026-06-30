// Profile Build worker handler skeleton for start_profile_build tasks.
import type { QueueTask } from "@persona-memory/contracts/queue";
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  type MarkProfileBuildStartedResult
} from "@persona-memory/db";
import { WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";

export interface HandleProfileBuildTaskInput {
  repository: ProfileBuildRepository;
  task: QueueTask;
}

// Handles profile-build queue tasks by delegating durable state changes to the repository.
export async function handleProfileBuildTask(input: HandleProfileBuildTaskInput): Promise<MarkProfileBuildStartedResult> {
  if (input.task.jobName !== "start_profile_build") {
    throw new WorkerFinalValidationError(`Unsupported profile build job '${input.task.jobName}'.`);
  }

  try {
    return await input.repository.markProfileBuildStarted({
      workspaceId: input.task.payload.workspaceId,
      profileBuildRunId: input.task.payload.profileBuildRunId
    });
  } catch (error) {
    if (error instanceof ProfileBuildRepositoryError) {
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}
