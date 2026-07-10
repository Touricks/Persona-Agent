// Warning badge tests: mount-time findings lookup (loader) and read-only deep-link rendering (view).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { loadProfileBuildWarningRunId, ProfileBuildWarningBadgeView } from "./ProfileBuildWarningBadge";

const now = "2026-07-01T00:00:00.000Z";

test("lights up for the latest run when its detail records issues", async () => {
  const fetcher = routingFetcher(overviewWithLatestRun(), profileBuildDetail({ issues: [traceIssue()] }));
  const runId = await loadProfileBuildWarningRunId("workspace_shell_test", { fetcher });

  expect(runId).toBe("profile_build_run_latest");
  // Exactly two mount-time reads: overview (limit:1) then that run's detail. No polling.
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe("/api/workspaces/workspace_shell_test/trace?limit=1");
  expect(String(fetcher.mock.calls[1]?.[0])).toBe(
    "/api/workspaces/workspace_shell_test/trace/profile-build/profile_build_run_latest"
  );
});

test("lights up when the run recorded redacted warnings but no issues", async () => {
  const fetcher = routingFetcher(overviewWithLatestRun(), profileBuildDetail({ warnings: ["source redacted after retention"] }));
  const runId = await loadProfileBuildWarningRunId("workspace_shell_test", { fetcher });

  expect(runId).toBe("profile_build_run_latest");
});

test("stays dark when the latest run has neither issues nor warnings", async () => {
  const fetcher = routingFetcher(overviewWithLatestRun(), profileBuildDetail({}));
  const runId = await loadProfileBuildWarningRunId("workspace_shell_test", { fetcher });

  expect(runId).toBeUndefined();
});

test("stays dark and skips the detail read when no run exists", async () => {
  const fetcher = routingFetcher(overviewWithNoRuns(), profileBuildDetail({ issues: [traceIssue()] }));
  const runId = await loadProfileBuildWarningRunId("workspace_shell_test", { fetcher });

  expect(runId).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("stays dark and never throws when the overview fetch rejects", async () => {
  const fetcher = vi.fn().mockRejectedValue(new Error("network down"));
  const runId = await loadProfileBuildWarningRunId("workspace_shell_test", { fetcher });

  expect(runId).toBeUndefined();
});

test("view renders an amber deep-link to the run's Trace detail", () => {
  const html = renderToStaticMarkup(
    <ProfileBuildWarningBadgeView runId="profile_build_run_latest" workspaceId="workspace shell test" />
  );

  expect(html).toContain('data-testid="build-warning-badge"');
  expect(html).toContain("/workspaces/workspace%20shell%20test/trace/profile-build/profile_build_run_latest");
  // English default label from the i18n singleton.
  expect(html).toContain("Open its trace detail.");
});

// Routes overview vs profile-build detail reads to the right fixture by URL shape.
function routingFetcher(overview: unknown, detail: unknown) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/profile-build/")) {
      return jsonResponse(detail);
    }
    return jsonResponse(overview);
  });
}

// Overview with one profile build (newest first, createdAt DESC per the repository contract).
function overviewWithLatestRun() {
  return {
    workspaceId: "workspace_shell_test",
    imports: [],
    profileBuilds: [
      {
        profileBuildRunId: "profile_build_run_latest",
        status: "completed",
        sourceDocumentIds: ["source_document_1"],
        targetRoleIds: ["role_target"],
        stepCount: 12,
        workflowToolCallCount: 3,
        providerTraceCount: 2,
        createdAt: now,
        updatedAt: now
      }
    ],
    chatSessions: [],
    queueOutbox: [],
    workerRuns: [],
    issues: []
  };
}

// Overview with no profile builds at all.
function overviewWithNoRuns() {
  return {
    workspaceId: "workspace_shell_test",
    imports: [],
    profileBuilds: [],
    chatSessions: [],
    queueOutbox: [],
    workerRuns: [],
    issues: []
  };
}

// Minimal explainability detail fixture parameterized by findings.
function profileBuildDetail({ issues = [], warnings = [] }: { issues?: unknown[]; warnings?: string[] }) {
  return {
    run: {
      id: "profile_build_run_latest",
      workspaceId: "workspace_shell_test",
      sourceDocumentIds: ["source_document_1"],
      targetRoleIds: ["role_target"],
      contextRoleIds: [],
      otherRoleIds: [],
      status: "completed",
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.profile-build.p0",
      resultSummary: {},
      warnings,
      createdAt: now,
      updatedAt: now
    },
    steps: [],
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: {
      workspaceId: "workspace_shell_test",
      profileBuildRunId: "profile_build_run_latest",
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues,
    stepViews: [
      {
        stepName: "prepare_build",
        label: "Prepare build",
        description: "Validate source readiness, speaker bindings, target roles, and build policy before queued work starts.",
        status: "succeeded",
        hasPersistedRow: true,
        outputSummary: {}
      }
    ],
    domainProgress: []
  };
}

// One trace issue row that satisfies the contract schema.
function traceIssue() {
  return {
    id: "trace_issue_1",
    workspaceId: "workspace_shell_test",
    traceScope: "profile_build",
    scopeId: "profile_build_run_latest",
    severity: "warning",
    issueCode: "PROFILE_CANDIDATE_REJECTED",
    message: "A candidate observation was rejected during verification.",
    createdAt: now
  };
}

// Creates a JSON fetch response for mocked client calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
