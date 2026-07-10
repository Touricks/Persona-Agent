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
import type { ReasoningEffort } from "@persona-memory/ai";
import { redactWorkerError, WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";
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

// Worker-supplied running lease for one delivery (task 086 D3): markProfileBuildStarted stamps the
// initial lease and the handler renews it every renewMs while the orchestration runs.
export interface ProfileBuildLease {
  ttlMs: number;
  renewMs: number;
  owner: string;
}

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
  // 092 slice 1: env PROFILE_EXTRACTION_REASONING_EFFORT, threaded into the extraction service to
  // override the per-section budget effort (default medium keeps 091/D4 behavior).
  reasoningEffort?: ReasoningEffort;
  attemptContext?: ProfileBuildAttemptContext;
  lease?: ProfileBuildLease;
}

export interface HandleProfileBuildTaskResult {
  extraction?: RunProfileSectionExtractionResult;
  merge?: RunProfileMergeAndVersionResult;
  skippedReason?: "trace_already_finalized" | "verification_already_succeeded" | "run_already_terminal";
  started: MarkProfileBuildStartedResult;
}

interface ProfileBuildLeaseRenewalHandle {
  stop(): void;
}

// Handles profile-build queue tasks by orchestrating durable Profile Build state.
export async function handleProfileBuildTask(input: HandleProfileBuildTaskInput): Promise<HandleProfileBuildTaskResult> {
  try {
    const task = startProfileBuildTaskSchema.parse(input.task);
    const started = await input.repository.markProfileBuildStarted({
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      ...(input.lease === undefined ? {} : { leaseTtlMs: input.lease.ttlMs, leaseOwner: input.lease.owner })
    });
    // Terminal-skip (task 086 D5): a stale Redis job / stalled-job reinjection for a run already
    // failed/cancelled/completed writes no further state — the run is left exactly as it is.
    if (started.alreadyTerminal === true) {
      return { started, skippedReason: "run_already_terminal" };
    }

    // The lease renewal timer runs for the whole orchestration; the finally clears it on every exit
    // path (success or throw) — a leaked interval would keep vitest / the process hanging.
    const leaseRenewal = startProfileBuildLeaseRenewal({
      repository: input.repository,
      workspaceId: task.payload.workspaceId,
      profileBuildRunId: task.payload.profileBuildRunId,
      lease: input.lease
    });
    try {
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
        ...(input.reasoningEffort === undefined ? {} : { reasoningEffort: input.reasoningEffort }),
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
    } finally {
      leaseRenewal.stop();
    }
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

// Starts the per-delivery lease renewal timer (task 086 D3). No lease → a no-op handle. On "lost" the
// sweeper (or a terminal transition) already moved the run off running, so the timer stops and logs;
// renewal transport errors only log (final correctness is enforced by the terminal-write guard). The
// caller's finally always calls stop(), so the interval never outlives the handler.
function startProfileBuildLeaseRenewal(input: {
  repository: ProfileBuildRepository;
  workspaceId: string;
  profileBuildRunId: string;
  lease: ProfileBuildLease | undefined;
}): ProfileBuildLeaseRenewalHandle {
  const lease = input.lease;
  if (lease === undefined) {
    return { stop: () => {} };
  }

  let renewing = false;
  let stopped = false;
  const interval = setInterval(() => {
    if (renewing || stopped) {
      return;
    }

    renewing = true;
    void input.repository
      .renewProfileBuildRunLease({
        workspaceId: input.workspaceId,
        profileBuildRunId: input.profileBuildRunId,
        leaseTtlMs: lease.ttlMs,
        leaseOwner: lease.owner
      })
      .then((outcome) => {
        if (outcome === "lost") {
          stopped = true;
          clearInterval(interval);
          console.log(
            JSON.stringify({ event: "profile_build_lease_lost", profileBuildRunId: input.profileBuildRunId, leaseOwner: lease.owner })
          );
        }
      })
      .catch((error) => {
        console.log(
          JSON.stringify({
            event: "profile_build_lease_renew_failed",
            profileBuildRunId: input.profileBuildRunId,
            reason: redactWorkerError(error)
          })
        );
      })
      .finally(() => {
        renewing = false;
      });
  }, lease.renewMs);
  // The renewal timer must never keep the process (or a vitest run) alive on its own.
  interval.unref();

  return {
    stop: () => {
      stopped = true;
      clearInterval(interval);
    }
  };
}
