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
  // Timestamps are localized (S1): the raw ISO string never reaches the DOM, but the year still does.
  expect(html).not.toContain(now);
  expect(html).toContain("2026");
});

test("profile-build trace detail omits the trace-issues panel but keeps redacted warnings (093)", () => {
  const detail = profileBuildTraceDetail();
  // Non-empty issues (e.g. PROFILE_CANDIDATE_REJECTED) must no longer surface a "Trace issues" Alert:
  // quote_mismatch rejections are the verification layer's normal corrective output, not a warning.
  detail.issues = [
    {
      id: "trace_issue_rejected",
      workspaceId: "workspace_trace_test",
      traceScope: "profile_build",
      scopeId: "profile_build_run_1",
      severity: "warning",
      issueCode: "PROFILE_CANDIDATE_REJECTED",
      message: "Candidate observation rejected: quote_mismatch.",
      createdAt: now
    }
  ];

  const html = renderToStaticMarkup(
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId="profile_build_run_1"
      state={{ status: "ready", data: detail }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).not.toContain("Trace issues");
  expect(html).not.toContain("PROFILE_CANDIDATE_REJECTED");
  expect(html).not.toContain("quote_mismatch");
  // The rare provider-redaction warning is a separate signal and still renders.
  expect(html).toContain("Redacted warnings");
  expect(html).toContain("Provider warning redacted.");
});

test("profile-build trace detail renders provider trace rejection reasons", () => {
  const detail = profileBuildTraceDetail();
  detail.providerTraces = [
    ...detail.providerTraces,
    {
      id: "provider_trace_rejected",
      workspaceId: "workspace_trace_test",
      profileBuildRunId: "profile_build_run_1",
      providerSurfaceId: "profile.extract.signal.v1",
      promptTemplateId: "prompt.profile-build.p0",
      jsonSchemaId: "profile-extraction-signal-set.v1",
      policyVersion: "persona-memory-v10-p0",
      requestHash: "hash_2",
      redactedRequest: { messageCount: 12 },
      parseStatus: "rejected",
      rejectionReason: "Provider extraction output failed schema validation.",
      latencyMs: 8,
      createdAt: now
    }
  ];

  const html = renderToStaticMarkup(
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId="profile_build_run_1"
      state={{ status: "ready", data: detail }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("Provider extraction output failed schema validation.");
});

test("profile-build trace detail renders per-section agent-run fields and grouped toolcalls", () => {
  const detail = profileBuildTraceDetail();
  const runId = "profile_build_run_1";
  detail.stepViews = [
    ...detail.stepViews,
    {
      stepName: "extract_profile_patch:role_profile",
      label: "Extract Role & Identity candidates",
      description: "Collect Role & Identity candidate observations for the target role in an isolated per-domain extraction channel.",
      status: "succeeded",
      hasPersistedRow: true,
      outputSummary: {
        sectionStatus: "extracted",
        agentRunSummary: { strategy: "fixed", rounds: 1, stopReason: "completed" }
      },
      startedAt: now,
      finishedAt: now
    },
    {
      stepName: "extract_profile_patch:dialogue_style",
      label: "Extract Dialogue Style candidates",
      description: "Collect Dialogue Style candidate observations for the target role in an isolated per-domain extraction channel.",
      status: "succeeded",
      hasPersistedRow: true,
      outputSummary: {
        sectionStatus: "empty_no_evidence",
        agentRunSummary: {
          strategy: "langchain",
          section: "dialogue_style",
          rounds: 3,
          stopReason: "fallback",
          fallbackReason: "capability_probe_failed"
        }
      },
      startedAt: now,
      finishedAt: now
    }
  ];
  detail.workflowToolCalls = [
    ...detail.workflowToolCalls,
    sectionToolCall(runId, "role_profile", 2, "append_profile_section_signals"),
    sectionToolCall(runId, "role_profile", 1, "emit_profile_section_signals"),
    sectionToolCall(runId, "dialogue_style", 1, "emit_profile_section_signals")
  ];

  const html = renderToStaticMarkup(
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId={runId}
      state={{ status: "ready", data: detail }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("stop: completed");
  expect(html).toContain("stop: fallback");
  expect(html).toContain("fallback: capability_probe_failed");
  expect(html).toContain("langchain");
  expect(html).toContain("empty_no_evidence");
  expect(html).toContain("2 tool calls");
  expect(html).toContain("1 tool call");
});

test("profile-build trace detail nests section sub-steps with n/5 progress under the extract rollup", () => {
  const detail = profileBuildTraceDetail();
  const extractStep = detail.stepViews[1];
  if (extractStep === undefined) {
    throw new Error("Expected an extraction rollup step in the trace fixture.");
  }
  extractStep.children = [
    sectionStepView("extract_profile_patch:role_profile", "Extract Role & Identity candidates", "succeeded"),
    sectionStepView("extract_profile_patch:dialogue_style", "Extract Dialogue Style candidates", "succeeded"),
    sectionStepView("extract_profile_patch:decision_action", "Extract Decision / Action candidates", "not_started"),
    sectionStepView("extract_profile_patch:relationship_memory", "Extract Relationship Memory candidates", "not_started"),
    sectionStepView("extract_profile_patch:topic_memory", "Extract Topic Memory candidates", "not_started")
  ];

  const html = renderToStaticMarkup(
    <TraceConsoleProfileBuildDetailView
      profileBuildRunId="profile_build_run_1"
      state={{ status: "ready", data: detail }}
      workspaceId="workspace_trace_test"
    />
  );

  expect(html).toContain("2/5 sections complete");
  expect(html).toContain("Extract Role &amp; Identity candidates");
  expect(html).toContain("Extract Topic Memory candidates");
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

// Builds one per-section extraction sub-step view nested under the extraction rollup.
function sectionStepView(
  stepName: string,
  label: string,
  status: TraceConsoleProfileBuildExplainabilityResponse["stepViews"][number]["status"]
): NonNullable<TraceConsoleProfileBuildExplainabilityResponse["stepViews"][number]["children"]>[number] {
  return {
    stepName: stepName as NonNullable<TraceConsoleProfileBuildExplainabilityResponse["stepViews"][number]["children"]>[number]["stepName"],
    label,
    description: `${label} in an isolated per-domain extraction channel.`,
    status,
    hasPersistedRow: status !== "not_started",
    outputSummary: {}
  };
}

// Builds one per-section extraction workflow tool-call row keyed by the append form the worker uses.
function sectionToolCall(
  runId: string,
  section: string,
  seq: number,
  toolName: string
): TraceConsoleProfileBuildExplainabilityResponse["workflowToolCalls"][number] {
  return {
    id: `workflow_tool_${section}_${seq}`,
    workspaceId: "workspace_trace_test",
    profileBuildRunId: runId,
    toolName,
    toolKind: "extract",
    inputSummary: { section, seq },
    outputSummary: { section, agentToolKind: "emit" },
    status: "succeeded",
    idempotencyKey: `profile-build:${runId}:${section}:${seq}:${toolName}`,
    createdAt: now
  };
}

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
        description: "Collect candidate profile observations across the five Persona profile domains without writing product memory.",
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
