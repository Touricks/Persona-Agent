// Task 086 D1: API-process watchdog that periodically expires stale queued and lease-expired
// profile build runs. The judgement/reclaim SQL lives in the repository (single atomic transaction);
// this module only owns the interval scheduling and structured logging, mirroring the dev-worker
// outbox publisher's reentrancy-guarded loop.
import type { ProfileBuildRepository } from "@persona-memory/db";

export interface StartProfileBuildRunSweeperOptions {
  profileBuildRepository: ProfileBuildRepository;
  // Sweep period in milliseconds (a first sweep runs immediately on start).
  intervalMs: number;
  // Q1/Q2 queued timeout threshold and heartbeat freshness window (ms), forwarded to the repository.
  queuedTimeoutMs: number;
  heartbeatFreshnessMs: number;
  // Structured log sink; defaults to console.log so runtime startup needs no extra wiring.
  log?: (line: string) => void;
}

export interface ProfileBuildRunSweeperHandle {
  stop(): void;
}

// Starts the periodic profile build run reconcile loop and returns a stop handle.
export function startProfileBuildRunSweeper(options: StartProfileBuildRunSweeperOptions): ProfileBuildRunSweeperHandle {
  const log = options.log ?? ((line: string): void => console.log(line));
  let sweeping = false;

  const sweepOnce = async (): Promise<void> => {
    // Single-flight guard: skip overlapping ticks so a slow reconcile never stacks.
    if (sweeping) {
      return;
    }

    sweeping = true;
    try {
      const expiredRuns = await options.profileBuildRepository.expireStalledProfileBuildRuns({
        queuedTimeoutMs: options.queuedTimeoutMs,
        heartbeatFreshnessMs: options.heartbeatFreshnessMs
      });
      for (const expiredRun of expiredRuns) {
        log(
          JSON.stringify({
            event: "profile_build_run_expired",
            profileBuildRunId: expiredRun.id,
            workspaceId: expiredRun.workspaceId,
            previousStatus: expiredRun.previousStatus,
            failureCode: expiredRun.failureCode
          })
        );
      }
    } catch (error) {
      // Never let a transient DB error tear down the interval; log and let the next tick retry.
      log(
        JSON.stringify({
          event: "profile_build_run_sweep_error",
          message: error instanceof Error ? error.message : String(error)
        })
      );
    } finally {
      sweeping = false;
    }
  };

  // Run one sweep immediately so a run left stale before startup is not held for a full interval.
  void sweepOnce();

  const interval = setInterval((): void => {
    void sweepOnce();
  }, options.intervalMs);
  // Background timer must not keep the process alive on its own; stop() is the primary teardown path.
  interval.unref?.();

  return {
    stop(): void {
      clearInterval(interval);
    }
  };
}
