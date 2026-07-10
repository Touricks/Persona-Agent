// Profile Build trace proxy tests for web-facing explainability mapping.
import { afterEach, expect, test, vi } from "vitest";
import type { TraceConsoleProfileBuildDetailResponse } from "@persona-memory/contracts";
import { GET } from "../../app/api/workspaces/[workspaceId]/trace/profile-build/[profileBuildRunId]/route";

const now = "2026-07-01T00:00:00.000Z";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("profile build trace proxy calls existing Fastify route and adds step views", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(rawTraceDetail()));
  vi.stubGlobal("fetch", fetcher);

  const response = await GET(new Request("http://web.test/api/workspaces/workspace_profile_test/trace/profile-build/run_proxy"), {
    params: Promise.resolve({
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "run_proxy"
    })
  });
  const body = await response.json();

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:8787/api/workspaces/workspace_profile_test/trace/profile-build/run_proxy"
  );
  expect(response.status).toBe(200);
  expect(body.run.id).toBe("run_proxy");
  expect(body.workflowToolCalls).toContainEqual(expect.objectContaining({ id: "tool_1", toolName: "start_profile_build" }));
  expect(body.providerTraces).toEqual([]);
  expect(body.candidateDetail).toMatchObject({ profileBuildRunId: "run_proxy", summaries: [] });
  expect(body.versionCommits).toEqual([]);
  expect(body.headMovements).toEqual([]);
  expect(body.issues).toEqual([]);
  expect(body.stepViews).toHaveLength(7);
  expect(body.stepViews[0]).toMatchObject({ label: "Prepare build", status: "succeeded" });
  expect(body.stepViews[1]).toMatchObject({ label: "Extract five-domain profile candidates", status: "not_started" });
  expect(body.stepViews[1].children.map((child: { stepName: string }) => child.stepName)).toEqual([
    "extract_profile_patch:role_profile",
    "extract_profile_patch:dialogue_style",
    "extract_profile_patch:decision_action",
    "extract_profile_patch:relationship_memory",
    "extract_profile_patch:topic_memory"
  ]);
  expect(body.domainProgress.map((domain: { label: string }) => domain.label)).toEqual([
    "Role & Identity",
    "Dialogue Style",
    "Decision / Action",
    "Relationships",
    "Topics"
  ]);
});

test("profile build trace proxy preserves upstream missing-run envelope", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "PROFILE_BUILD_RUN_NOT_FOUND",
          message: "Profile build run was not found.",
          requestId: "req-proxy"
        }
      },
      404
    )
  );
  vi.stubGlobal("fetch", fetcher);

  const response = await GET(new Request("http://web.test/api/workspaces/workspace_profile_test/trace/profile-build/missing"), {
    params: Promise.resolve({
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "missing"
    })
  });
  const body = await response.json();

  expect(response.status).toBe(404);
  expect(body.error.code).toBe("PROFILE_BUILD_RUN_NOT_FOUND");
});

test("profile build trace proxy returns a typed parse error for old trace detail shapes", async () => {
  const { candidateDetail, mergeSummary, ...legacyTraceDetail } = rawTraceDetail();
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(legacyTraceDetail));
  vi.stubGlobal("fetch", fetcher);

  const response = await GET(new Request("http://web.test/api/workspaces/workspace_profile_test/trace/profile-build/run_proxy"), {
    params: Promise.resolve({
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "run_proxy"
    })
  });
  const body = await response.json();

  expect(candidateDetail).toBeDefined();
  expect(mergeSummary).toBeDefined();
  expect(response.status).toBe(502);
  expect(body.error.code).toBe("UPSTREAM_RESPONSE_PARSE_ERROR");
  expect(body.error.issues).toContainEqual(expect.objectContaining({ path: "candidateDetail" }));
});

// Builds a raw Fastify Trace Console detail fixture.
function rawTraceDetail(): TraceConsoleProfileBuildDetailResponse {
  return {
    run: {
      id: "run_proxy",
      workspaceId: "workspace_profile_test",
      sourceDocumentIds: ["source_processed"],
      targetRoleIds: ["role_target"],
      contextRoleIds: [],
      otherRoleIds: [],
      status: "queued",
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      resultSummary: {},
      warnings: [],
      createdAt: now,
      updatedAt: now
    },
    steps: [
      {
        id: "step_prepare",
        workspaceId: "workspace_profile_test",
        profileBuildRunId: "run_proxy",
        stepName: "prepare_build",
        status: "succeeded",
        inputRef: {},
        outputSummary: { prepared: true },
        createdAt: now,
        finishedAt: now
      }
    ],
    workflowToolCalls: [
      {
        id: "tool_1",
        workspaceId: "workspace_profile_test",
        profileBuildRunId: "run_proxy",
        toolName: "start_profile_build",
        toolKind: "trace",
        inputSummary: {},
        outputSummary: {},
        status: "succeeded",
        idempotencyKey: "profile-build:run_proxy:start",
        createdAt: now
      }
    ],
    providerTraces: [],
    candidateDetail: {
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "run_proxy",
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: []
  };
}

// Creates a JSON fetch response for mocked proxy calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
