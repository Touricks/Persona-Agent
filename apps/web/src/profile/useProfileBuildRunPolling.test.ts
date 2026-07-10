// @vitest-environment happy-dom
// Behavioral lock for the 089 Profile Build poll-restart deadlock fix. The hook owns the persisted
// run-detail poll loop; the fix is a pollGeneration counter in the poll effect deps so that a 409
// takeover re-adopting the SAME run id (a same-value setActiveRunId React bails out of) still tears
// down and restarts the poll effect instead of stranding the page on the loading banner.
//
// Real system boundary only: fetch is stubbed via vi.stubGlobal (matching trace-console-proxy.test.ts /
// profile-build-trace-proxy.test.ts). No internal module is mocked. Fake timers drive the 2s poll.
import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { TraceConsoleProfileBuildExplainabilityResponse } from "@persona-memory/contracts";
import { useProfileBuildRunPolling } from "./ProfileBuildPage";

const workspaceId = "workspace_polling_test";
const runId = "profile_build_run_polling";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("re-adopting the same run id after a failed detail fetch restarts polling (pollGeneration deadlock fix)", async () => {
  vi.useFakeTimers();
  // Every detail fetch returns a typed error envelope; the assertion is only that a fresh fetch is
  // issued and the run-detail state leaves loading, not that a specific run detail renders.
  const { calls, fetcher } = stubFetch(() => errorResponse());
  vi.stubGlobal("fetch", fetcher);

  const { result } = renderHook(() => useProfileBuildRunPolling(workspaceId));
  await flushAsync(); // mount-restore overview resolves (no runs) -> no active run, no poll yet
  expect(result.current.runDetailState.status).toBe("idle");
  expect(calls.detail).toBe(0);

  // First adoption: polling starts, the first detail fetch fails, the banner leaves loading for error.
  await act(async () => {
    result.current.reconnectRun(runId);
  });
  await flushAsync();
  expect(calls.detail).toBe(1);
  expect(result.current.runDetailState.status).toBe("error");

  // Re-adopt the SAME run id, exactly what the 409 takeover does. Without the pollGeneration bump the
  // same-value setActiveRunId bails out, the poll effect never re-runs, and the page stays on loading
  // forever with detail fetch count frozen at 1 (the deadlock). The fix re-issues the fetch.
  await act(async () => {
    result.current.reconnectRun(runId);
  });
  await flushAsync();
  expect(calls.detail).toBe(2);
  expect(result.current.runDetailState.status).toBe("error");
});

test("a reconnected terminal run is fetched once and never re-polled", async () => {
  vi.useFakeTimers();
  const { calls, fetcher } = stubFetch(() => readyResponse("completed"));
  vi.stubGlobal("fetch", fetcher);

  const { result } = renderHook(() => useProfileBuildRunPolling(workspaceId));
  await flushAsync();

  await act(async () => {
    result.current.reconnectRun(runId);
  });
  await flushAsync();
  expect(result.current.runDetailState.status).toBe("ready");
  expect(calls.detail).toBe(1);

  // A terminal run must not have scheduled a 2s re-poll (088 one-shot semantics); advancing well past
  // the interval issues no further request.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(6000);
  });
  expect(calls.detail).toBe(1);
});

test("a reconnected queued run keeps polling on the 2s interval", async () => {
  vi.useFakeTimers();
  const { calls, fetcher } = stubFetch(() => readyResponse("queued"));
  vi.stubGlobal("fetch", fetcher);

  const { result } = renderHook(() => useProfileBuildRunPolling(workspaceId));
  await flushAsync();

  await act(async () => {
    result.current.reconnectRun(runId);
  });
  await flushAsync();
  expect(calls.detail).toBe(1);

  // Each 2s tick issues the next poll while the run is still queued/running, proving the negative in the
  // terminal test above is a real gate rather than a broken timer harness.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(calls.detail).toBe(2);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000);
  });
  expect(calls.detail).toBe(3);
});

interface FetchCalls {
  detail: number;
  overview: number;
}

// Routes the two endpoints the hook touches: the trace overview (mount-restore) and the profile-build
// trace detail (poll). Detail responses come from a fresh-Response factory so each call gets an
// unconsumed body. Counts let assertions detect a re-issued fetch without reaching into React internals.
function stubFetch(detail: () => Response): { calls: FetchCalls; fetcher: typeof fetch } {
  const calls: FetchCalls = { detail: 0, overview: 0 };
  const fetcher = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.includes("/trace/profile-build/")) {
      calls.detail += 1;
      return detail();
    }
    calls.overview += 1;
    return overviewResponse();
  });

  return { calls, fetcher: fetcher as unknown as typeof fetch };
}

// Flushes the awaited fetch/promise chains (and any due fake timers) inside act so state updates settle
// without an act warning. Advancing by 0 repeatedly drains the microtask queue between awaits.
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 3; index += 1) {
      await vi.advanceTimersByTimeAsync(0);
    }
  });
}

// Builds an empty-but-valid trace overview so mount-restore resolves with no run to adopt.
function overviewResponse(): Response {
  return jsonResponse({
    workspaceId,
    imports: [],
    profileBuilds: [],
    chatSessions: [],
    queueOutbox: [],
    workerRuns: [],
    issues: []
  });
}

// Builds the upstream missing-run envelope shape the profile-build trace proxy forwards on failure.
function errorResponse(): Response {
  return jsonResponse({ error: { code: "PROFILE_BUILD_RUN_NOT_FOUND", message: "Profile build run was not found." } }, 404);
}

// Builds a minimal-but-schema-valid explainability response for a run in the given lifecycle status.
function readyResponse(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]): Response {
  return jsonResponse(explainabilityResponse(status));
}

function explainabilityResponse(
  status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]
): TraceConsoleProfileBuildExplainabilityResponse {
  const iso = "2026-06-30T09:00:00.000Z";
  return {
    run: {
      id: runId,
      workspaceId,
      sourceDocumentIds: ["source_processed"],
      targetRoleIds: ["role_target"],
      contextRoleIds: [],
      otherRoleIds: [],
      status,
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      resultSummary: {},
      warnings: [],
      createdAt: iso,
      updatedAt: iso
    },
    steps: [],
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: {
      workspaceId,
      profileBuildRunId: runId,
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: [],
    stepViews: [],
    domainProgress: []
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}
