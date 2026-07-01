// Profile Build explainability adapter tests for persisted trace detail rows.
import { expect, test } from "vitest";
import type { TraceConsoleProfileBuildDetailResponse } from "@persona-memory/contracts";
import {
  buildProfileBuildDomainProgress,
  buildProfileBuildExplainabilityResponse,
  shouldPollProfileBuildRun
} from "./profile-build-explainability";

const now = "2026-07-01T00:00:00.000Z";

test("builds all seven step views when persisted detail has only prepare step", () => {
  const detail = buildProfileBuildExplainabilityResponse(rawTraceDetail());

  expect(detail.stepViews.map((step) => step.stepName)).toEqual([
    "prepare_build",
    "extract_profile_patch",
    "verify_candidate_signals",
    "merge_profile_patch",
    "save_persona_version",
    "retention_cleanup",
    "write_trace"
  ]);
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
  expect(shouldPollProfileBuildRun("failed")).toBe(false);
});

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
