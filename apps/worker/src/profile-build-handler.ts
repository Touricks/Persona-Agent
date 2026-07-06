// Profile Build worker orchestrator (B4): drives per-section extraction, per-section authoritative
// verification, merge, version save, retention, and trace finalization for one durable build run.
// Aggregate terminal status follows the B3 decision table: role_profile failure fails the run;
// non-core failed_* domains produce completed_partial and forbid retention discard (carry-forward).
import {
  ProfileBuildRepository,
  ProfileBuildRepositoryError,
  type MarkProfileBuildStartedResult
} from "@persona-memory/db";
import { startProfileBuildTaskSchema, type QueueTask } from "@persona-memory/contracts/queue";
import { WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";
import type { ProfileBuildLangChainModel } from "@persona-memory/deepagent-runtime";
import {
  hasFailedSection,
  runProfileSectionExtraction,
  type ProfileBuildAttemptContext,
  type ProfileBuildRuntime,
  type RunProfileSectionExtractionResult
} from "./profile-section-extraction-service";
import type { ProfileExtractionProvider } from "./profile-extraction-provider";
import { runProfileMergeAndVersion, type ProfileMergeRuntime, type RunProfileMergeAndVersionResult } from "./profile-merge-service";
import type { PersonaEmbeddingIndexer } from "./persona-embedding-indexer";
import type { ProfileMergeProvider } from "./profile-merge-provider";

export interface HandleProfileBuildTaskInput {
  provider: ProfileExtractionProvider;
  repository: ProfileBuildRepository;
  task: QueueTask;
  mergeProvider?: ProfileMergeProvider;
  mergeRuntime?: ProfileMergeRuntime;
  embeddingIndexer?: PersonaEmbeddingIndexer;
  buildRuntime?: ProfileBuildRuntime;
  buildLangchainModel?: ProfileBuildLangChainModel;
  sectionConcurrency?: number;
  attemptContext?: ProfileBuildAttemptContext;
}

export interface HandleProfileBuildTaskResult {
  extraction?: RunProfileSectionExtractionResult;
  merge?: RunProfileMergeAndVersionResult;
  skippedReason?: "trace_already_finalized" | "verification_already_succeeded";
  started: MarkProfileBuildStartedResult;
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
      // Redelivery after completed extraction+verification: rebuild the durable section map so the
      // merge/finalize/retention decisions stay identical to the original delivery.
      const sectionStatuses = await input.repository.getProfileBuildSectionStatusMap({
        workspaceId: task.payload.workspaceId,
        profileBuildRunId: task.payload.profileBuildRunId
      });
      const merge = await runProfileMergeAndVersion({
        repository: input.repository,
        workspaceId: task.payload.workspaceId,
        profileBuildRunId: task.payload.profileBuildRunId,
        sectionStatuses,
        retentionAllowed: !hasFailedSection(sectionStatuses),
        ...(input.mergeProvider === undefined ? {} : { provider: input.mergeProvider }),
        ...(input.mergeRuntime === undefined ? {} : { runtime: input.mergeRuntime }),
        ...(input.embeddingIndexer === undefined ? {} : { embeddingIndexer: input.embeddingIndexer })
      });
      return { started, merge, skippedReason: "verification_already_succeeded" };
    }

    const extraction = await runProfileSectionExtraction({
      repository: input.repository,
      provider: input.provider,
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      ...(input.buildRuntime === undefined ? {} : { runtime: input.buildRuntime }),
      ...(input.buildLangchainModel === undefined ? {} : { langchainModel: input.buildLangchainModel }),
      ...(input.sectionConcurrency === undefined ? {} : { sectionConcurrency: input.sectionConcurrency }),
      ...(input.attemptContext === undefined ? {} : { attemptContext: input.attemptContext })
    });
    const merge = await runProfileMergeAndVersion({
      repository: input.repository,
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      sectionStatuses: extraction.sectionStatuses,
      retentionAllowed: !hasFailedSection(extraction.sectionStatuses),
      ...(input.mergeProvider === undefined ? {} : { provider: input.mergeProvider }),
      ...(input.mergeRuntime === undefined ? {} : { runtime: input.mergeRuntime }),
      ...(input.embeddingIndexer === undefined ? {} : { embeddingIndexer: input.embeddingIndexer })
    });

    return { started, extraction, merge };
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
