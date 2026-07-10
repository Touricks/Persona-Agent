// Profile Build explainability adapter tests for persisted trace detail rows.
import { expect, test } from "vitest";
import type { TraceConsoleProfileBuildDetailResponse, TraceProfileBuildSummary, WorkflowToolCall } from "@persona-memory/contracts";
import {
  buildProfileBuildDomainProgress,
  buildProfileBuildExplainabilityResponse,
  groupProfileBuildToolCallsBySection,
  selectAgentRunSummary,
  selectLatestProfileBuildRunId,
  selectResumableProfileBuildRunId,
  selectSectionStatus,
  shouldPollProfileBuildRun,
  summarizeSectionStepProgress
} from "./profile-build-explainability";

const now = "2026-07-01T00:00:00.000Z";

test("nests the five per-section extraction steps under the extract rollup when only prepare persisted", () => {
  const detail = buildProfileBuildExplainabilityResponse(rawTraceDetail());

  // Seven top-level steps; the section steps are no longer flattened at the top level.
  expect(detail.stepViews.map((step) => step.stepName)).toEqual([
    "prepare_build",
    "extract_profile_patch",
    "verify_candidate_signals",
    "merge_profile_patch",
    "save_persona_version",
    "retention_cleanup",
    "write_trace"
  ]);
  expect(detail.stepViews.every((step) => !step.stepName.includes(":"))).toBe(true);

  const extractStep = detail.stepViews.find((step) => step.stepName === "extract_profile_patch");
  expect(extractStep?.children?.map((child) => child.stepName)).toEqual([
    "extract_profile_patch:role_profile",
    "extract_profile_patch:dialogue_style",
    "extract_profile_patch:decision_action",
    "extract_profile_patch:relationship_memory",
    "extract_profile_patch:topic_memory"
  ]);
  expect(extractStep?.children?.every((child) => child.status === "not_started" && child.hasPersistedRow === false)).toBe(true);

  expect(detail.stepViews[0]).toMatchObject({
    label: "Prepare build",
    status: "succeeded",
    hasPersistedRow: true
  });
  expect(detail.stepViews[1]).toMatchObject({
    label: "Extract five-domain profile candidates",
    status: "not_started",
    hasPersistedRow: false
  });
});

test("summarizes section step progress as the succeeded count over the child total", () => {
  expect(
    summarizeSectionStepProgress([
      { status: "succeeded" },
      { status: "succeeded" },
      { status: "succeeded" },
      { status: "running" },
      { status: "not_started" }
    ])
  ).toEqual({ completed: 3, total: 5 });
});

test("summarizes progress from the persisted section children of a built explainability response", () => {
  const detail = buildProfileBuildExplainabilityResponse(rawTraceDetailWithSectionSteps());
  const extractStep = detail.stepViews.find((step) => step.stepName === "extract_profile_patch");

  expect(summarizeSectionStepProgress(extractStep?.children ?? [])).toEqual({ completed: 3, total: 5 });
});

test("builds five zero-count domain progress rows", () => {
  const progress = buildProfileBuildDomainProgress(rawTraceDetail());

  expect(progress.map((domain) => domain.label)).toEqual([
    "Role & Identity",
    "Dialogue Style",
    "Decision / Action",
    "Relationships",
    "Topics"
  ]);
  expect(progress.every((domain) => domain.status === "not_started")).toBe(true);
  expect(progress.every((domain) => domain.candidateCount === 0 && domain.verifiedCount === 0 && domain.rejectedCount === 0)).toBe(true);
});

test("builds domain progress from durable candidate summaries", () => {
  const progress = buildProfileBuildDomainProgress({
    candidateDetail: {
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "profile_build_run_test",
      summaries: [
        {
          targetRoleId: "role_target",
          section: "dialogue_style",
          totalCount: 3,
          acceptedCount: 2,
          rejectedCount: 1,
          rejectionReasons: [{ reason: "quote_mismatch", count: 1 }]
        }
      ],
      candidatesByTargetRole: []
    }
  });

  expect(progress).toContainEqual(
    expect.objectContaining({
      section: "dialogue_style",
      status: "recorded",
      candidateCount: 3,
      verifiedCount: 2,
      rejectedCount: 1
    })
  );
});

test("polls only queued and running runs", () => {
  expect(shouldPollProfileBuildRun("queued")).toBe(true);
  expect(shouldPollProfileBuildRun("running")).toBe(true);
  expect(shouldPollProfileBuildRun("completed")).toBe(false);
  expect(shouldPollProfileBuildRun("completed_no_delta")).toBe(false);
  expect(shouldPollProfileBuildRun("completed_partial")).toBe(false);
  expect(shouldPollProfileBuildRun("failed")).toBe(false);
  expect(shouldPollProfileBuildRun("cancelled")).toBe(false);
});

test("selects the latest queued or running run to resume polling", () => {
  const profileBuilds = [
    buildSummary({ profileBuildRunId: "run_latest", status: "running" }),
    buildSummary({ profileBuildRunId: "run_older", status: "completed" })
  ];

  expect(selectResumableProfileBuildRunId(profileBuilds)).toBe("run_latest");
});

test("does not resume polling when the latest run is terminal", () => {
  const profileBuilds = [buildSummary({ profileBuildRunId: "run_latest", status: "completed" })];

  expect(selectResumableProfileBuildRunId(profileBuilds)).toBeUndefined();
});

test("does not resume polling when there are no runs", () => {
  expect(selectResumableProfileBuildRunId([])).toBeUndefined();
});

test("selects the latest run regardless of status for mount restore", () => {
  const terminal = [buildSummary({ profileBuildRunId: "run_done", status: "completed" })];
  // Mount restore adopts a terminal run for read-only render, while the resumable selector does not.
  expect(selectLatestProfileBuildRunId(terminal)).toBe("run_done");
  expect(selectResumableProfileBuildRunId(terminal)).toBeUndefined();

  const inFlight = [
    buildSummary({ profileBuildRunId: "run_live", status: "running" }),
    buildSummary({ profileBuildRunId: "run_older", status: "completed" })
  ];
  expect(selectLatestProfileBuildRunId(inFlight)).toBe("run_live");

  expect(selectLatestProfileBuildRunId([])).toBeUndefined();
});

test("selects a typed fixed-strategy agent run summary from a section step output", () => {
  const summary = selectAgentRunSummary({
    sectionStatus: "extracted",
    agentRunSummary: { strategy: "fixed", rounds: 1, stopReason: "completed" }
  });

  expect(summary).toEqual({ strategy: "fixed", rounds: 1, stopReason: "completed" });
});

test("selects a langchain agent run summary carrying fallback, section, and redaction fields", () => {
  const summary = selectAgentRunSummary({
    agentRunSummary: {
      strategy: "langchain",
      section: "dialogue_style",
      rounds: 3,
      stopReason: "fallback",
      fallbackReason: "capability_probe_failed",
      noEvidenceReasonRedactions: 2
    }
  });

  expect(summary).toEqual({
    strategy: "langchain",
    section: "dialogue_style",
    rounds: 3,
    stopReason: "fallback",
    fallbackReason: "capability_probe_failed",
    noEvidenceReasonRedactions: 2
  });
});

test("returns undefined when the agent run summary is missing or malformed", () => {
  expect(selectAgentRunSummary({})).toBeUndefined();
  expect(selectAgentRunSummary({ agentRunSummary: null })).toBeUndefined();
  expect(selectAgentRunSummary({ agentRunSummary: { strategy: "unknown", rounds: 1, stopReason: "completed" } })).toBeUndefined();
  expect(selectAgentRunSummary({ agentRunSummary: { strategy: "fixed", rounds: "one", stopReason: "completed" } })).toBeUndefined();
});

test("reads the per-section status string or undefined", () => {
  expect(selectSectionStatus({ sectionStatus: "failed_provider" })).toBe("failed_provider");
  expect(selectSectionStatus({})).toBeUndefined();
  expect(selectSectionStatus({ sectionStatus: 3 })).toBeUndefined();
});

test("groups per-section extraction toolcalls by section in observed seq order", () => {
  const runId = "profile_build_run_group";
  const grouped = groupProfileBuildToolCallsBySection(runId, [
    toolCall({ idempotencyKey: `profile-build:${runId}:role_profile:2:append_profile_section_signals`, section: "role_profile" }),
    toolCall({ idempotencyKey: `profile-build:${runId}:role_profile:1:emit_profile_section_signals`, section: "role_profile" }),
    toolCall({ idempotencyKey: `profile-build:${runId}:dialogue_style:1:emit_profile_section_signals`, section: "dialogue_style" }),
    toolCall({ idempotencyKey: `profile-build:${runId}:verify_candidate_signals`, toolName: "verify_candidate_signals" })
  ]);

  expect(grouped.sectionGroups.map((group) => group.section)).toEqual(["role_profile", "dialogue_style"]);
  expect(grouped.sectionGroups[0]?.label).toBe("Role & Identity");
  expect(grouped.sectionGroups[0]?.toolCalls.map((call) => call.idempotencyKey)).toEqual([
    `profile-build:${runId}:role_profile:1:emit_profile_section_signals`,
    `profile-build:${runId}:role_profile:2:append_profile_section_signals`
  ]);
  expect(grouped.ungrouped.map((call) => call.toolName)).toEqual(["verify_candidate_signals"]);
});

test("groups a toolcall by outputSummary.section when its idempotency key does not parse", () => {
  const grouped = groupProfileBuildToolCallsBySection("run_x", [
    toolCall({ idempotencyKey: "opaque-key-without-section", section: "topic_memory" })
  ]);

  expect(grouped.sectionGroups.map((group) => group.section)).toEqual(["topic_memory"]);
  expect(grouped.ungrouped).toHaveLength(0);
});

// Builds a workflow tool-call fixture, optionally tagging its outputSummary with a section.
function toolCall(overrides: Partial<WorkflowToolCall> & { section?: string }): WorkflowToolCall {
  const { section, ...rest } = overrides;

  return {
    id: `workflow_tool_${rest.idempotencyKey ?? "row"}`,
    workspaceId: "workspace_group_test",
    profileBuildRunId: "profile_build_run_group",
    toolName: "emit_profile_section_signals",
    toolKind: "extract",
    inputSummary: {},
    outputSummary: section === undefined ? {} : { section, agentToolKind: "emit" },
    status: "succeeded",
    idempotencyKey: "profile-build:profile_build_run_group:role_profile:1:emit_profile_section_signals",
    createdAt: now,
    ...rest
  };
}

// Builds a Trace Console profile-build summary fixture.
function buildSummary(overrides: Partial<TraceProfileBuildSummary>): TraceProfileBuildSummary {
  return {
    profileBuildRunId: "run_1",
    status: "completed",
    sourceDocumentIds: ["source_1"],
    targetRoleIds: ["role_1"],
    stepCount: 7,
    workflowToolCallCount: 9,
    providerTraceCount: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

// Builds a raw Trace Console detail fixture with prepare plus three succeeded per-section steps, so the
// built explainability response nests three succeeded children under the extraction rollup.
function rawTraceDetailWithSectionSteps(): TraceConsoleProfileBuildDetailResponse {
  const detail = rawTraceDetail();
  const succeededSectionStep = (stepName: string) => ({
    id: `step_${stepName}`,
    workspaceId: "workspace_profile_test",
    profileBuildRunId: "profile_build_run_test",
    stepName,
    status: "succeeded" as const,
    inputRef: {},
    outputSummary: { sectionStatus: "extracted" },
    createdAt: now,
    finishedAt: now
  });

  return {
    ...detail,
    steps: [
      ...detail.steps,
      succeededSectionStep("extract_profile_patch:role_profile"),
      succeededSectionStep("extract_profile_patch:dialogue_style"),
      succeededSectionStep("extract_profile_patch:decision_action")
    ]
  };
}

// Builds a raw Trace Console detail fixture with intentionally incomplete step rows.
function rawTraceDetail(): TraceConsoleProfileBuildDetailResponse {
  return {
    run: {
      id: "profile_build_run_test",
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
        profileBuildRunId: "profile_build_run_test",
        stepName: "prepare_build",
        status: "succeeded",
        inputRef: {},
        outputSummary: { prepared: true },
        createdAt: now,
        finishedAt: now
      }
    ],
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: {
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "profile_build_run_test",
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: []
  };
}
