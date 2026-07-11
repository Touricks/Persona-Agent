// Profile Build client tests for Product API request wiring and response parsing.
import { expect, test, vi } from "vitest";
import type {
  SourceBindingSummaryListResponse,
  StartProfileBuildResponse,
  TraceConsoleProfileBuildExplainabilityResponse,
  WorkspaceRoleListResponse
} from "@persona-memory/contracts";
import {
  buildDefaultProfileBuildRequest,
  loadProfileBuildRunDetail,
  loadProfileBuildView,
  startProfileBuild
} from "./profile-build-client";

test("loads profile build sources and roles", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(sourceSummaryResponse()))
    .mockResolvedValueOnce(jsonResponse(roleListResponse()));
  const result = await loadProfileBuildView("workspace_profile_test", { apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
    "http://api.test/api/workspaces/workspace_profile_test/sources",
    "http://api.test/api/workspaces/workspace_profile_test/roles"
  ]);
  if (result.status !== "ready") {
    throw new Error("Expected ready profile build view state.");
  }
  expect(result.sources.map((source) => source.sourceDocumentId)).toEqual(["source_pending", "source_processed"]);
  expect(result.roles.map((role) => role.displayName)).toEqual(["Alice Target", "Bob Context"]);
});

test("builds default request from processed sources and target context roles", () => {
  const request = buildDefaultProfileBuildRequest(sourceSummaryResponse().sources, roleListResponse().roles);

  expect(request).toEqual({
    sourceDocumentIds: ["source_processed"],
    targetRoleIds: ["role_target"],
    contextRoleIds: ["role_context"],
    otherRoleIds: [],
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "profile-extract-section-v2"
  });
});

test("excludes discarded processed sources from default build request", () => {
  const response = sourceSummaryResponse();
  const processedSource = response.sources[1];
  if (processedSource === undefined) {
    throw new Error("Expected processed source fixture.");
  }
  response.sources[1] = { ...processedSource, lifecycleStatus: "discarded" };

  expect(buildDefaultProfileBuildRequest(response.sources, roleListResponse().roles)).toBeUndefined();
});

test("does not build request without processed source or target role", () => {
  expect(buildDefaultProfileBuildRequest([], roleListResponse().roles)).toBeUndefined();
  expect(buildDefaultProfileBuildRequest(sourceSummaryResponse().sources, [])).toBeUndefined();
});

test("starts profile build through one POST", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(startResponse(), 201));
  const request = buildDefaultProfileBuildRequest(sourceSummaryResponse().sources, roleListResponse().roles);
  if (request === undefined) {
    throw new Error("Expected profile build request.");
  }

  const result = await startProfileBuild("workspace_profile_test", request, { apiBaseUrl: "http://api.test", fetcher });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_profile_test/profile-builds");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual(request);
  expect(result).toMatchObject({ run: { status: "queued" }, outbox: { jobName: "start_profile_build" } });
});

test("loads persisted profile build run detail through trace proxy", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(runDetailResponse()));
  const result = await loadProfileBuildRunDetail("workspace_profile_test", "profile_build_run_web", {
    apiBaseUrl: "http://api.test",
    fetcher
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://api.test/api/workspaces/workspace_profile_test/trace/profile-build/profile_build_run_web"
  );
  expect(result).toMatchObject({
    run: { id: "profile_build_run_web", status: "queued" },
    stepViews: [{ label: "Prepare build" }],
    domainProgress: [{ label: "Role & Identity" }]
  });
});

test("maps ProfileBuildService dependency errors", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "API_DEPENDENCY_MISSING",
          message: "Profile build service is not configured.",
          requestId: "req-test"
        }
      },
      503
    )
  );
  const result = await startProfileBuild(
    "workspace_profile_test",
    {
      sourceDocumentIds: ["source_processed"],
      targetRoleIds: ["role_target"],
      contextRoleIds: [],
      otherRoleIds: [],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1"
    },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(result).toMatchObject({
    status: "error",
    errorCode: "API_DEPENDENCY_MISSING",
    message: "Profile build service is not configured."
  });
});

test("maps duplicate in-flight profile build 409 conflicts", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT",
          message: "A profile build is already queued or running for this workspace.",
          requestId: "req-test"
        }
      },
      409
    )
  );
  const result = await startProfileBuild(
    "workspace_profile_test",
    {
      sourceDocumentIds: ["source_processed"],
      targetRoleIds: ["role_target"],
      contextRoleIds: [],
      otherRoleIds: [],
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1"
    },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(result).toMatchObject({
    status: "error",
    statusCode: 409,
    errorCode: "PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT"
  });
});

// Builds source binding summary fixtures for profile build tests.
function sourceSummaryResponse(): SourceBindingSummaryListResponse {
  return {
    sources: [
      {
        sourceDocumentId: "source_pending",
        filename: "pending.txt",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        bindingStatus: "pending",
        canDelete: false,
        speakerCount: 2,
        confirmedBindingCount: 1,
        canonicalMessageCount: 12,
        createdAt: "2026-06-30T08:00:00.000Z"
      },
      {
        sourceDocumentId: "source_processed",
        filename: "processed.txt",
        parseStatus: "parsed",
        lifecycleStatus: "staged",
        bindingStatus: "processed",
        canDelete: false,
        speakerCount: 2,
        confirmedBindingCount: 2,
        canonicalMessageCount: 20,
        createdAt: "2026-06-30T08:30:00.000Z"
      }
    ]
  };
}

// Builds role list fixtures for profile build tests.
function roleListResponse(): WorkspaceRoleListResponse {
  return {
    roles: [
      {
        id: "role_target",
        workspaceId: "workspace_profile_test",
        displayName: "Alice Target",
        note: "Owner profile",
        aliases: ["Alice"],
        profileClass: "target",
        createdAt: "2026-06-30T08:00:00.000Z",
        updatedAt: "2026-06-30T08:10:00.000Z"
      },
      {
        id: "role_context",
        workspaceId: "workspace_profile_test",
        displayName: "Bob Context",
        note: "Relationship context",
        aliases: ["Bob"],
        profileClass: "context",
        createdAt: "2026-06-30T08:05:00.000Z",
        updatedAt: "2026-06-30T08:15:00.000Z"
      }
    ]
  };
}

// Builds a queued Profile Build response fixture.
function startResponse(): StartProfileBuildResponse {
  return {
    run: {
      id: "profile_build_run_web",
      workspaceId: "workspace_profile_test",
      sourceDocumentIds: ["source_processed"],
      targetRoleIds: ["role_target"],
      contextRoleIds: ["role_context"],
      otherRoleIds: [],
      status: "queued",
      policyVersion: "policy.v1",
      promptVersion: "prompt.v1",
      resultSummary: {},
      warnings: [],
      createdAt: "2026-06-30T09:00:00.000Z",
      updatedAt: "2026-06-30T09:00:00.000Z"
    },
    steps: [
      {
        id: "profile_build_step_prepare",
        workspaceId: "workspace_profile_test",
        profileBuildRunId: "profile_build_run_web",
        stepName: "prepare_build",
        status: "queued",
        inputRef: {},
        outputSummary: {},
        createdAt: "2026-06-30T09:00:00.000Z"
      }
    ],
    outbox: {
      id: "queue_outbox_web",
      queueName: "profile-build",
      jobName: "start_profile_build",
      jobId: "profile-build:profile_build_run_web"
    }
  };
}

// Builds a persisted Profile Build run detail fixture.
function runDetailResponse(): TraceConsoleProfileBuildExplainabilityResponse {
  return {
    run: startResponse().run,
    steps: startResponse().steps,
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: emptyCandidateDetail(),
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: [],
    stepViews: [
      {
        stepName: "prepare_build",
        label: "Prepare build",
        description: "Validate source readiness, speaker bindings, target roles, and build policy before queued work starts.",
        status: "queued",
        hasPersistedRow: true,
        outputSummary: {}
      }
    ],
    domainProgress: [
      {
        section: "role_profile",
        label: "Role & Identity",
        status: "not_started",
        candidateCount: 0,
        verifiedCount: 0,
        rejectedCount: 0
      }
    ]
  };
}

// Builds an empty candidate detail fixture for persisted run responses.
function emptyCandidateDetail(): TraceConsoleProfileBuildExplainabilityResponse["candidateDetail"] {
  return {
    workspaceId: "workspace_profile_test",
    profileBuildRunId: "profile_build_run_web",
    summaries: [],
    candidatesByTargetRole: []
  };
}

// Creates a JSON fetch response for mocked network calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
