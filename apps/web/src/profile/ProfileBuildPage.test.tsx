// Profile Build render tests for data-backed scope and queued run states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type {
  SourceBindingSummary,
  TraceConsoleProfileBuildExplainabilityResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { ProfileBuildContent } from "./ProfileBuildPage";
import type { ProfileBuildReadyState } from "./profile-build-client";
import { ProfileRouteIndexPage } from "./ProfileRouteIndexPage";

test("profile build content renders processed sources target roles and start action", () => {
  const html = renderProfileBuildContent({ state: readyState() });

  expect(html).toContain("Build scope");
  expect(html).toContain("Processed sources");
  expect(html).toContain("processed.txt");
  expect(html).toContain("Target people");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Context people");
  expect(html).toContain("Bob Context");
  expect(html).toContain("Start Profile Build");
});

test("profile route index links to split build and preview routes", () => {
  const html = renderToStaticMarkup(<ProfileRouteIndexPage workspaceId="workspace_profile_test" />);

  expect(html).toContain("Open Profile Build");
  expect(html).toContain("/workspaces/workspace_profile_test/profile/build");
  expect(html).toContain("Open Profile Preview");
  expect(html).toContain("/workspaces/workspace_profile_test/profile/preview");
});

test("profile build content blocks start without processed source or target role", () => {
  const html = renderProfileBuildContent({
    state: {
      status: "ready",
      sources: [pendingSource()],
      roles: []
    }
  });

  expect(html).toContain("Process a source in Role Registry before starting Profile Build.");
  expect(html).toContain("Create or bind one target person before starting Profile Build.");
  expect(html).toContain("A processed source and one target person are required before Profile Build can start.");
});

test("profile build content treats discarded processed sources as unavailable", () => {
  const html = renderProfileBuildContent({
    state: {
      status: "ready",
      sources: [discardedProcessedSource()],
      roles: [targetRole()]
    }
  });

  expect(html).toContain("Process a source in Role Registry before starting Profile Build.");
  expect(html).toContain("processed source has already been discarded after Profile Build retention");
  expect(html).not.toContain("discarded_processed.txt");
});

test("profile build content renders persisted run explainability", () => {
  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: runDetailResponse() }
  });

  expect(html).toContain("Build run loaded from persisted trace state.");
  expect(html).toContain("profile_build_run_web");
  expect(html).toContain("Prepare build");
  expect(html).toContain("Extract five-domain profile candidates");
  expect(html).toContain("This step has not started yet.");
  expect(html).toContain("Role &amp; Identity");
  expect(html).toContain("Dialogue Style");
  expect(html).toContain("Decision / Action");
  expect(html).toContain("Relationships");
  expect(html).toContain("Topics");
  expect(html).toContain("Extraction has not run yet.");
  expect(html).toContain("No verified candidates have been recorded.");
  expect(html).toContain("No PersonaDocument version has been saved.");
  expect(html).toContain("/api/workspaces/workspace_profile_test/trace/profile-build/profile_build_run_web");
  expect(html).not.toContain("Alice prefers concise replies");
});

test("profile build content renders API error state", () => {
  const html = renderToStaticMarkup(
    <ProfileBuildContent
      isStarting={false}
      onStartBuild={vi.fn()}
      runDetailState={{ status: "idle" }}
      state={{
        status: "error",
        errorCode: "API_DEPENDENCY_MISSING",
        message: "Profile build service is not configured.",
        statusCode: 503
      }}
      workspaceId="workspace_profile_test"
    />
  );

  expect(html).toContain("API_DEPENDENCY_MISSING");
  expect(html).toContain("Profile build service is not configured.");
});

// Renders Profile Build content with default no-op callbacks.
function renderProfileBuildContent({
  state,
  runDetailState = { status: "idle" }
}: {
  runDetailState?: Parameters<typeof ProfileBuildContent>[0]["runDetailState"];
  state: ProfileBuildReadyState;
}): string {
  return renderToStaticMarkup(
    <ProfileBuildContent
      isStarting={false}
      onStartBuild={vi.fn()}
      runDetailState={runDetailState}
      state={state}
      workspaceId="workspace_profile_test"
    />
  );
}

// Builds a ready profile build state fixture.
function readyState(): ProfileBuildReadyState {
  return {
    status: "ready",
    sources: [pendingSource(), processedSource()],
    roles: [targetRole(), contextRole()]
  };
}

// Builds one pending source summary fixture.
function pendingSource(): SourceBindingSummary {
  return {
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
  };
}

// Builds one processed source summary fixture.
function processedSource(): SourceBindingSummary {
  return {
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
  };
}

// Builds one processed source that retention cleanup already made unavailable for build.
function discardedProcessedSource(): SourceBindingSummary {
  return {
    ...processedSource(),
    sourceDocumentId: "source_discarded_processed",
    filename: "discarded_processed.txt",
    lifecycleStatus: "discarded"
  };
}

// Builds one target role fixture.
function targetRole(): WorkspaceRole {
  return {
    id: "role_target",
    workspaceId: "workspace_profile_test",
    displayName: "Alice Target",
    note: "Owner profile",
    aliases: ["Alice"],
    profileClass: "target",
    createdAt: "2026-06-30T08:00:00.000Z",
    updatedAt: "2026-06-30T08:10:00.000Z"
  };
}

// Builds one context role fixture.
function contextRole(): WorkspaceRole {
  return {
    id: "role_context",
    workspaceId: "workspace_profile_test",
    displayName: "Bob Context",
    note: "Relationship context",
    aliases: ["Bob"],
    profileClass: "context",
    createdAt: "2026-06-30T08:05:00.000Z",
    updatedAt: "2026-06-30T08:15:00.000Z"
  };
}

// Builds a persisted Profile Build run detail fixture.
function runDetailResponse(): TraceConsoleProfileBuildExplainabilityResponse {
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
    workflowToolCalls: [],
    providerTraces: [],
    candidateDetail: {
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "profile_build_run_web",
      summaries: [],
      candidatesByTargetRole: []
    },
    mergeSummary: {},
    versionCommits: [],
    headMovements: [],
    issues: [],
    stepViews: [
      {
        stepName: "prepare_build",
        label: "Prepare build",
        description: "Validate source readiness, speaker bindings, target roles, and build policy before queued work starts.",
        status: "succeeded",
        hasPersistedRow: true,
        outputSummary: { prepared: true },
        finishedAt: "2026-06-30T09:00:00.000Z"
      },
      {
        stepName: "extract_profile_patch",
        label: "Extract five-domain profile candidates",
        description: "Collect candidate profile observations across the five PersonaDocument domains without writing product memory.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      },
      {
        stepName: "verify_candidate_signals",
        label: "Verify candidate signals",
        description: "Check candidate observations against canonical evidence, speaker bindings, role classes, and product policy.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      },
      {
        stepName: "merge_profile_patch",
        label: "Merge profile changes",
        description: "Merge verified observations into backend-owned profile changes for each target role.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      },
      {
        stepName: "save_persona_version",
        label: "Save Persona version",
        description: "Persist a changed PersonaDocument version, profile blocks, active head, and head movement audit.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      },
      {
        stepName: "retention_cleanup",
        label: "Apply source retention",
        description: "Discard or redact raw source artifacts after a successful merge according to the source retention policy.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      },
      {
        stepName: "write_trace",
        label: "Finalize build trace",
        description: "Finalize persisted trace summaries, warnings, and issues so the run can be audited.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {}
      }
    ],
    domainProgress: [
      { section: "role_profile", label: "Role & Identity", status: "not_started", candidateCount: 0, verifiedCount: 0, rejectedCount: 0 },
      { section: "dialogue_style", label: "Dialogue Style", status: "not_started", candidateCount: 0, verifiedCount: 0, rejectedCount: 0 },
      { section: "decision_action", label: "Decision / Action", status: "not_started", candidateCount: 0, verifiedCount: 0, rejectedCount: 0 },
      { section: "relationship_memory", label: "Relationships", status: "not_started", candidateCount: 0, verifiedCount: 0, rejectedCount: 0 },
      { section: "topic_memory", label: "Topics", status: "not_started", candidateCount: 0, verifiedCount: 0, rejectedCount: 0 }
    ]
  };
}
