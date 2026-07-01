// Trace Console Profile Build detail render tests for persisted explainability rows.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import type { TraceConsoleProfileBuildExplainabilityResponse } from "@persona-memory/contracts";
import { TraceConsoleProfileBuildDetailView } from "./TraceConsoleProfileBuildDetailView";

const now = "2026-07-01T00:00:00.000Z";

test("profile-build trace detail renders read-only workflow evidence", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId="profile_build_run_1"
      state={{ status: "ready", data: profileBuildTraceDetail() }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Profile Build Trace");
  expect(html).toContain("Read-only workflow audit");
  expect(html).toContain("Prepare build");
  expect(html).toContain("Extract five-domain profile candidates");
  expect(html).toContain("Candidate and rejection summary");
  expect(html).toContain("Role &amp; Identity");
  expect(html).toContain("1 accepted");
  expect(html).toContain("Provider/tool calls");
  expect(html).toContain("Merge/version/head");
  expect(html).toContain("1 source discarded");
  expect(html).toContain("Redacted warnings");
  expect(html).not.toContain("Replay");
  expect(html).not.toContain("Repair");
  expect(html).not.toContain("manual DTO");
  expect(html).not.toContain("PersonaDocument editor");
});

test("profile-build trace detail renders typed unavailable state", () => {
  const html = renderToStaticMarkup(
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId="missing_run"
      state={{
        status: "unavailable",
        workspaceId: "workspace_trace_test",
        message: "Profile build run was not found.",
        statusCode: 404
      }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Profile Build trace unavailable");
  expect(html).toContain("Profile build run was not found.");
  expect(html).toContain("Status 404");
});

// Builds a representative Profile Build explainability response.
function profileBuildTraceDetail(): TraceConsoleProfileBuildExplainabilityResponse {
  return {
    run: {
      id: "profile_build_run_1",
      workspaceId: "workspace_trace_test",
      sourceDocumentIds: ["source_document_1"],
      targetRoleIds: ["role_target"],
      contextRoleIds: ["role_context"],
      otherRoleIds: [],
      status: "completed",
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.profile-build.p0",
      resultSummary: { acceptedCandidates: 1 },
      warnings: ["Provider warning redacted."],
      createdAt: now,
      updatedAt: now
    },
    steps: [
      {
        id: "profile_step_1",
        workspaceId: "workspace_trace_test",
        profileBuildRunId: "profile_build_run_1",
        stepName: "prepare_build",
        status: "succeeded",
        inputRef: {},
        outputSummary: { sourceCount: 1 },
        startedAt: now,
        finishedAt: now,
        createdAt: now
      }
    ],
    workflowToolCalls: [
      {
        id: "workflow_tool_1",
        workspaceId: "workspace_trace_test",
        profileBuildRunId: "profile_build_run_1",
        toolName: "verify_candidate_signals",
        toolKind: "trace",
        inputSummary: { candidateCount: 1 },
        outputSummary: { acceptedCount: 1 },
        status: "succeeded",
        idempotencyKey: "profile-build:profile_build_run_1:verify",
        createdAt: now
      }
    ],
    providerTraces: [
      {
        id: "provider_trace_1",
        workspaceId: "workspace_trace_test",
        profileBuildRunId: "profile_build_run_1",
        providerSurfaceId: "profile_build",
        promptTemplateId: "prompt.profile-build.p0",
        jsonSchemaId: "profile-extraction-signal-set.v1",
        policyVersion: "persona-memory-v10-p0",
        requestHash: "hash_1",
        redactedRequest: { messageCount: 42 },
        redactedResponse: { signalCount: 1 },
        parseStatus: "parsed",
        latencyMs: 12,
        createdAt: now
      }
    ],
    candidateDetail: {
      workspaceId: "workspace_trace_test",
      profileBuildRunId: "profile_build_run_1",
      summaries: [
        {
          targetRoleId: "role_target",
          section: "role_profile",
          totalCount: 1,
          acceptedCount: 1,
          rejectedCount: 0,
          rejectionReasons: []
        }
      ],
      candidatesByTargetRole: []
    },
    mergeSummary: { changedSections: 1 },
    versionCommits: [],
    headMovements: [],
    retentionResult: {
      workspaceId: "workspace_trace_test",
      profileBuildRunId: "profile_build_run_1",
      discardedSourceDocumentIds: ["source_document_1"],
      redactedCanonicalMessageCount: 42
    },
    issues: [],
    stepViews: [
      {
        stepName: "prepare_build",
        label: "Prepare build",
        description: "Validate source readiness, speaker bindings, target roles, and build policy before queued work starts.",
        status: "succeeded",
        hasPersistedRow: true,
        outputSummary: { sourceCount: 1 },
        startedAt: now,
        finishedAt: now
      },
      {
        stepName: "extract_profile_patch",
        label: "Extract five-domain profile candidates",
        description: "Collect candidate profile observations across the five PersonaDocument domains without writing product memory.",
        status: "succeeded",
        hasPersistedRow: true,
        outputSummary: { candidateCount: 1 },
        startedAt: now,
        finishedAt: now
      }
    ],
    domainProgress: [
      {
        section: "role_profile",
        label: "Role & Identity",
        status: "recorded",
        candidateCount: 1,
        verifiedCount: 1,
        rejectedCount: 0
      }
    ]
  };
}
