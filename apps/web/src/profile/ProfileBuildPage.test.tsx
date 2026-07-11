// @vitest-environment happy-dom
// Profile Build render tests for data-backed scope and queued run states.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import {
  profileBuildRunLeaseExpiredErrorCode,
  profileBuildWorkerUnavailableErrorCode,
  type SourceBindingSummary,
  type TraceConsoleProfileBuildExplainabilityResponse,
  type WorkspaceRole
} from "@persona-memory/contracts";
import { formatElapsedSeconds, ProfileBuildActionErrorBanner, ProfileBuildContent } from "./ProfileBuildPage";
import type { ProfileBuildReadyState } from "./profile-build-client";
import { isProfileBuildRunQueuedOverdue, selectRunFailureCode } from "./profile-build-explainability";
import { ProfileRouteIndexPage } from "./ProfileRouteIndexPage";

afterEach(() => {
  cleanup();
});

test("formats elapsed time under a minute in seconds", () => {
  const startedAt = "2026-07-04T03:19:05.000Z";
  const nowMs = new Date("2026-07-04T03:19:50.000Z").getTime();

  expect(formatElapsedSeconds(startedAt, nowMs)).toBe("45s");
});

test("formats elapsed time at or above a minute in minutes and seconds", () => {
  const startedAt = "2026-07-04T03:19:05.000Z";
  const nowMs = new Date("2026-07-04T03:20:10.000Z").getTime();

  expect(formatElapsedSeconds(startedAt, nowMs)).toBe("1m 5s");
});

test("queued overdue check flags a run waiting past the threshold from createdAt", () => {
  const createdAt = "2026-07-04T03:19:05.000Z";
  const withinWindowMs = new Date("2026-07-04T03:19:35.000Z").getTime();
  const pastWindowMs = new Date("2026-07-04T03:20:10.000Z").getTime();

  expect(isProfileBuildRunQueuedOverdue(createdAt, withinWindowMs)).toBe(false);
  expect(isProfileBuildRunQueuedOverdue(createdAt, pastWindowMs)).toBe(true);
});

test("queued overdue check returns false for an unparseable createdAt", () => {
  expect(isProfileBuildRunQueuedOverdue("not-a-timestamp", Date.now())).toBe(false);
});

test("run failure code selector reads a string failureCode and ignores non-strings", () => {
  expect(selectRunFailureCode({ failureCode: profileBuildWorkerUnavailableErrorCode })).toBe(profileBuildWorkerUnavailableErrorCode);
  expect(selectRunFailureCode({ failureCode: 42 })).toBeUndefined();
  expect(selectRunFailureCode({})).toBeUndefined();
});

test("profile build content renders processed sources target roles and start action", () => {
  const html = renderProfileBuildContent({ state: readyState() });

  expect(html).toContain("Build readiness");
  expect(html).toContain("Source readiness");
  expect(html).toContain("Binding readiness");
  expect(html).toContain("People included in this build");
  expect(html).not.toContain("retained only as history after cleanup");
  expect(html).not.toContain("Target owns PersonaDocument and Persona Agent.");
  expect(html).not.toContain("RelationshipMemory counterpart");
  expect(html).toContain("Build scope");
  expect(html).toContain("Sources available for build");
  expect(html).toContain("processed.txt");
  expect(html).toContain("Target people");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Context people");
  expect(html).toContain("Bob Context");
  expect(html).toContain("Start Profile Build");
  expect(html).toContain('data-testid="profile-build-start-action"');
  expect(html).toContain('aria-controls="profile-build-readiness-scope-content" aria-expanded="true"');
  expect(html).toContain('data-testid="profile-build-summary-layout"');
  expect(html).toContain('data-testid="profile-build-workspace-layout"');
  expect(html).toContain('data-container-query-min-width="1040"');
  expect(html).not.toContain(">source_processed<");
});

test("starting a build forces an already-collapsed readiness and scope group open", () => {
  const props = {
    onStartBuild: vi.fn(),
    runDetailState: { status: "idle" } as const,
    state: readyState(),
    workspaceId: "workspace_profile_disclosure"
  };
  const { rerender } = render(<ProfileBuildContent {...props} isStarting={false} />);
  const disclosure = screen.getByRole("button", { name: /build readiness/i });

  fireEvent.click(disclosure);
  expect(disclosure.getAttribute("aria-expanded")).toBe("false");

  rerender(<ProfileBuildContent {...props} isStarting />);
  expect(screen.getByRole("button", { name: /build readiness/i }).getAttribute("aria-expanded")).toBe("true");
});

test("mission control timeline collapses to the current step with an expand action", () => {
  const html = renderCollapsedProfileBuildContent(readyState());

  expect(html).toContain("Prepare build");
  expect(html).not.toContain("Extract five-domain profile candidates");
  expect(html).toContain("12 total");
  expect(html).toContain("Expand all steps");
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

  // Never-processed source: the scope empty state is the "process a source" prompt and binding
  // readiness still asks to bind speakers (no processed history exists to archive).
  expect(html).toContain("Process a source in Role Registry before starting Profile Build.");
  expect(html).toContain("Create or bind one target person before starting Profile Build.");
  expect(html).toContain("A processed source and one target person are required before Profile Build can start.");
  expect(html).toContain("Bind speakers first");
  expect(html).not.toContain("Bindings archived with sources");
  expect(html).not.toContain("No sources are available for a new build");
});

test("profile build content explains consumed processed sources and archives binding readiness", () => {
  const html = renderProfileBuildContent({
    state: {
      status: "ready",
      sources: [discardedProcessedSource()],
      roles: [targetRole()]
    }
  });

  // The scope empty state switches to the retention-consumed explanation (moved out of the run card),
  // not the never-processed prompt, and the run card no longer renders the old discarded notice.
  expect(html).toContain("No sources are available for a new build");
  expect(html).toContain("processed source had its content discarded by the retention policy after build");
  expect(html).not.toContain("Process a source in Role Registry before starting Profile Build.");
  expect(html).not.toContain("processed source has already been discarded after Profile Build retention");
  // Binding readiness reads as archived (neutral), not a stale "bind speakers first" instruction.
  expect(html).toContain("Bindings archived with sources");
  expect(html).not.toContain("Bind speakers first");
  expect(html).not.toContain("discarded_processed.txt");
});

test("profile build content shows the six build modules without the run-metadata module or trace buttons", () => {
  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: completedRunDetailResponse() }
  });

  // The six modules that ship on the build page (readiness, five-domain, run, scope, people, timeline).
  expect(html).toContain('data-testid="build-readiness-card"');
  expect(html).toContain('data-testid="build-domains-title"');
  expect(html).toContain('data-testid="build-run-title"');
  expect(html).toContain('data-testid="build-scope-card-title"');
  expect(html).toContain('data-testid="build-scope-strip-title"');
  expect(html).toContain('data-testid="build-timeline-title"');
  expect(html).toContain("Build completed");
  expect(html).toContain("Prepare build");
  expect(html).toContain("Role &amp; Identity");

  // The run-metadata module and both trace-link buttons are gone; issues/warnings live in Trace now.
  expect(html).not.toContain("Run metadata");
  expect(html).not.toContain("Redacted provider traces");
  expect(html).not.toContain("Candidate and rejection summary");
  expect(html).not.toContain("Merge, version, and retention summary");
  expect(html).not.toContain("Open Trace Console");
  expect(html).not.toContain("Open profile-build trace");
  expect(html).not.toContain("/workspaces/workspace_profile_test/trace/profile-build/profile_build_run_web");
});

test("profile build content disables start and explains a queued or running in-flight run", () => {
  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: runDetailResponse() }
  });

  expect(html).toContain("A profile build is already queued or running for this workspace.");
  expect(startButtonTag(html)).toContain("disabled");
});

test("profile build content keeps start enabled with no in-flight run for a completed run", () => {
  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: completedRunDetailResponse() }
  });

  expect(html).not.toContain("A profile build is already queued or running for this workspace.");
  expect(startButtonTag(html)).not.toContain("disabled");
});

test("mission control timeline localizes step timestamps instead of rendering raw ISO", () => {
  const detail = completedRunDetailResponse();
  const prepareStep = detail.stepViews[0];
  if (prepareStep === undefined) {
    throw new Error("Expected a prepare step in the Profile Build fixture.");
  }
  // A timeline-only ISO that appears in no other module, so its absence proves the timeline localized it.
  detail.stepViews[0] = { ...prepareStep, finishedAt: "2026-06-30T09:03:33.000Z" };

  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail }
  });

  expect(html).not.toContain("2026-06-30T09:03:33.000Z");
  expect(html).toContain("2026");
});

test("mission control timeline nests section sub-steps under the extraction rollup with n/5 progress", () => {
  const detail = completedRunDetailResponse();
  const extractStep = detail.stepViews[1];
  if (extractStep === undefined) {
    throw new Error("Expected extraction step in Profile Build fixture.");
  }
  extractStep.status = "running";
  extractStep.children = [
    sectionStepView("extract_profile_patch:role_profile", "Extract Role & Identity candidates", "succeeded"),
    sectionStepView("extract_profile_patch:dialogue_style", "Extract Dialogue Style candidates", "succeeded"),
    sectionStepView("extract_profile_patch:decision_action", "Extract Decision / Action candidates", "succeeded"),
    sectionStepView("extract_profile_patch:relationship_memory", "Extract Relationship Memory candidates", "running"),
    sectionStepView("extract_profile_patch:topic_memory", "Extract Topic Memory candidates", "not_started")
  ];

  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail }
  });

  // Parent rollup shows 3/5 progress; section children render as indented, tagged sub-step rows.
  expect(html).toContain("3/5 sections complete");
  expect(html).toContain("build-step-child-row");
  expect(html).toContain("Extract Role &amp; Identity candidates");
});

test("mission control timeline section rollup defaults to expanded with an accessible fold toggle", () => {
  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: runDetailResponse() }
  });

  // The extract rollup exposes a fold toggle labeled by the timeline toggle key and defaults to expanded.
  // MUI Collapse keeps children mounted even when collapsed, so the default-expanded state is locked on the
  // toggle's aria-expanded="true", not on child presence; child presence is asserted separately below.
  const toggleTag = sectionToggleTag(html);
  expect(toggleTag).toContain('aria-expanded="true"');
  expect(toggleTag).toContain('aria-label="Toggle section sub-steps"');
  expect(html).toContain('data-testid="build-step-child-row"');
});

test("mission control timeline shows elapsed time and domain copy for a running extraction step", () => {
  const detail = completedRunDetailResponse();
  const extractStep = detail.stepViews[1];
  if (extractStep === undefined) {
    throw new Error("Expected extraction step in Profile Build fixture.");
  }
  detail.stepViews[1] = {
    ...extractStep,
    status: "running",
    startedAt: "2026-06-30T09:00:00.000Z",
    finishedAt: undefined
  };

  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail }
  });

  expect(html).toContain("running for");
  expect(html).toContain("Extracting candidates across all five profile domains in one model call");
});

test("mission control timeline renders per-section agent run fields for a persisted section step", () => {
  const detail = completedRunDetailResponse();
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
        agentRunSummary: { strategy: "langchain", section: "role_profile", rounds: 2, stopReason: "completed" }
      },
      finishedAt: "2026-06-30T09:05:00.000Z"
    }
  ];

  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail }
  });

  expect(html).toContain("langchain");
  expect(html).toContain("stop: completed");
  expect(html).toContain("extracted");
});

test("profile build content explains no-delta and failed run states", () => {
  const noDeltaDetail = completedRunDetailResponse();
  noDeltaDetail.run.status = "completed_no_delta";
  noDeltaDetail.versionCommits = [];
  noDeltaDetail.headMovements = [];
  const failedDetail = completedRunDetailResponse();
  failedDetail.run.status = "failed";
  const extractStep = failedDetail.stepViews[1];
  if (extractStep === undefined) {
    throw new Error("Expected extraction step in Profile Build fixture.");
  }
  failedDetail.stepViews[1] = {
    ...extractStep,
    status: "failed",
    errorSummary: { code: "PROVIDER_TIMEOUT", redacted: true }
  };

  const noDeltaHtml = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: noDeltaDetail }
  });
  const failedHtml = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: failedDetail }
  });

  expect(noDeltaHtml).toContain("No profile delta");
  expect(noDeltaHtml).toContain("No profile version was saved for this run.");
  expect(failedHtml).toContain("Build failed");
  // The redacted step error still surfaces on the timeline; run-level warnings now live in Trace only.
  expect(failedHtml).toContain("Redacted error");
  expect(failedHtml).toContain("PROVIDER_TIMEOUT");
});

test("profile build content explains a completed_partial run state", () => {
  const partialDetail = completedRunDetailResponse();
  partialDetail.run.status = "completed_partial";

  const partialHtml = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: partialDetail }
  });

  expect(partialHtml).toContain("Build completed with gaps");
  expect(partialHtml).toContain("one or more profile domains failed and were left unchanged");
});

test("profile build content warns when a queued run waits past the client overdue threshold", () => {
  const overdueDetail = runDetailResponse();
  overdueDetail.run.status = "queued";
  overdueDetail.run.createdAt = "2026-06-30T09:00:00.000Z";

  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: overdueDetail }
  });

  expect(html).toContain("Build queued longer than expected");
  expect(html).toContain("waiting for worker execution beyond the expected window");
});

test("profile build content keeps the plain queued copy for a freshly queued run", () => {
  const freshDetail = runDetailResponse();
  freshDetail.run.status = "queued";
  freshDetail.run.createdAt = new Date(Date.now() - 5000).toISOString();

  const html = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: freshDetail }
  });

  expect(html).toContain("The workflow has been accepted and is waiting for worker execution.");
  expect(html).not.toContain("Build queued longer than expected");
});

test("profile build content shows lifecycle-specific bodies for worker-unavailable and lease-expired failures", () => {
  const workerUnavailableDetail = completedRunDetailResponse();
  workerUnavailableDetail.run.status = "failed";
  workerUnavailableDetail.run.resultSummary = { failureCode: profileBuildWorkerUnavailableErrorCode };
  const leaseExpiredDetail = completedRunDetailResponse();
  leaseExpiredDetail.run.status = "failed";
  leaseExpiredDetail.run.resultSummary = { failureCode: profileBuildRunLeaseExpiredErrorCode };

  const workerUnavailableHtml = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: workerUnavailableDetail }
  });
  const leaseExpiredHtml = renderProfileBuildContent({
    state: readyState(),
    runDetailState: { status: "ready", detail: leaseExpiredDetail }
  });

  expect(workerUnavailableHtml).toContain("Build failed");
  expect(workerUnavailableHtml).toContain("The build service did not pick up this run and it was marked failed automatically.");
  expect(workerUnavailableHtml).not.toContain("The main page shows only redacted error and warning summaries.");
  expect(leaseExpiredHtml).toContain("The worker executing this run stopped responding and the run was reclaimed as failed.");
});

test("profile build action error banner localizes the worker-unavailable 503 rejection", () => {
  const html = renderToStaticMarkup(
    <ProfileBuildActionErrorBanner
      actionError={{
        status: "error",
        errorCode: profileBuildWorkerUnavailableErrorCode,
        message: "Profile build worker is not running or unreachable.",
        statusCode: 503
      }}
    />
  );

  expect(html).toContain("WORKER_UNAVAILABLE");
  expect(html).toContain("The build service is not running, so the request was rejected.");
  expect(html).not.toContain("Profile build worker is not running or unreachable.");
});

test("profile build action error banner passes through non-worker-unavailable messages", () => {
  const html = renderToStaticMarkup(
    <ProfileBuildActionErrorBanner
      actionError={{
        status: "error",
        errorCode: "API_DEPENDENCY_MISSING",
        message: "Profile build service is not configured.",
        statusCode: 503
      }}
    />
  );

  expect(html).toContain("API_DEPENDENCY_MISSING");
  expect(html).toContain("Profile build service is not configured.");
  expect(html).not.toContain("The build service is not running, so the request was rejected.");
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
      expandListsForServerRender
      isStarting={false}
      onStartBuild={vi.fn()}
      runDetailState={runDetailState}
      state={state}
    />
  );
}

// Extracts the opening <button> tag that wraps the Start Profile Build label from server-rendered
// markup, so a test can assert whether that specific button carries the disabled attribute.
function startButtonTag(html: string): string {
  const labelIndex = html.indexOf("Start Profile Build");
  if (labelIndex === -1) {
    throw new Error("Expected a Start Profile Build button in the rendered markup.");
  }
  const openIndex = html.lastIndexOf("<button", labelIndex);
  return html.slice(openIndex, html.indexOf(">", openIndex) + 1);
}

// Extracts the section fold toggle's opening <button> tag (anchored on its accessible label) so a test
// can assert its default expanded state and label live on the same control.
function sectionToggleTag(html: string): string {
  const marker = 'aria-label="Toggle section sub-steps"';
  const markerIndex = html.indexOf(marker);
  if (markerIndex === -1) {
    throw new Error("Expected a section fold toggle in the rendered markup.");
  }
  const openIndex = html.lastIndexOf("<button", markerIndex);
  return html.slice(openIndex, html.indexOf(">", markerIndex) + 1);
}

// Renders Profile Build content with collapsed lists, matching production defaults.
function renderCollapsedProfileBuildContent(state: ProfileBuildReadyState): string {
  return renderToStaticMarkup(
    <ProfileBuildContent
      isStarting={false}
      onStartBuild={vi.fn()}
      runDetailState={{ status: "idle" }}
      state={state}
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

// Builds one per-section extraction sub-step view for the nested extraction rollup.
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

// Builds a completed persisted run detail fixture with candidate, version, and retention summaries.
function completedRunDetailResponse(): TraceConsoleProfileBuildExplainabilityResponse {
  const detail = runDetailResponse();
  detail.run.status = "completed";
  detail.providerTraces = [
    {
      id: "provider_trace_1",
      workspaceId: "workspace_profile_test",
      profileBuildRunId: "profile_build_run_web",
      providerSurfaceId: "text-provider",
      promptTemplateId: "profile-build",
      jsonSchemaId: "profile-signals",
      policyVersion: "policy.v1",
      requestHash: "sha256:redacted",
      redactedRequest: { prompt: "redacted" },
      redactedResponse: { status: "redacted" },
      parseStatus: "parsed",
      tokenUsage: { input: 100, output: 80 },
      latencyMs: 250,
      createdAt: "2026-06-30T09:01:00.000Z"
    }
  ];
  detail.candidateDetail.summaries = [
    {
      targetRoleId: "role_target",
      section: "role_profile",
      totalCount: 3,
      acceptedCount: 2,
      rejectedCount: 1,
      rejectionReasons: [{ reason: "quote_mismatch", count: 1 }]
    }
  ];
  detail.domainProgress[0] = {
    section: "role_profile",
    label: "Role & Identity",
    status: "recorded",
    candidateCount: 3,
    verifiedCount: 2,
    rejectedCount: 1
  };
  detail.mergeSummary = { targetsMerged: 1, acceptedSignals: 2 };
  detail.versionCommits = [
    {
      id: "commit_profile_4",
      workspaceId: "workspace_profile_test",
      targetRoleId: "role_target",
      commitNumber: 4,
      trigger: "conversation_profile_merge",
      sourceManifestHash: "sha256:manifest",
      profileDocumentHash: "sha256:document",
      createdAt: "2026-06-30T09:08:00.000Z"
    }
  ];
  detail.headMovements = [
    {
      id: "head_move_4",
      workspaceId: "workspace_profile_test",
      targetRoleId: "role_target",
      toCommitId: "commit_profile_4",
      reason: "profile_merge_finalize",
      requestedBy: "system",
      createdAt: "2026-06-30T09:08:01.000Z"
    }
  ];
  detail.retentionResult = {
    workspaceId: "workspace_profile_test",
    profileBuildRunId: "profile_build_run_web",
    discardedSourceDocumentIds: ["source_processed"],
    redactedCanonicalMessageCount: 7
  };

  return detail;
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
        description: "Collect candidate profile observations across the five Persona profile domains without writing product memory.",
        status: "not_started",
        hasPersistedRow: false,
        outputSummary: {},
        children: [
          sectionStepView("extract_profile_patch:role_profile", "Extract Role & Identity candidates", "not_started"),
          sectionStepView("extract_profile_patch:dialogue_style", "Extract Dialogue Style candidates", "not_started"),
          sectionStepView("extract_profile_patch:decision_action", "Extract Decision / Action candidates", "not_started"),
          sectionStepView("extract_profile_patch:relationship_memory", "Extract Relationship Memory candidates", "not_started"),
          sectionStepView("extract_profile_patch:topic_memory", "Extract Topic Memory candidates", "not_started")
        ]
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
        description: "Persist a changed Persona profile version, profile blocks, active head, and head movement audit.",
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
