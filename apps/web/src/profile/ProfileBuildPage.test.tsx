// Profile Build render tests for data-backed scope and queued run states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type {
  SourceBindingSummary,
  StartProfileBuildResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { ProfileBuildContent } from "./ProfileBuildPage";
import type { ProfileBuildReadyState } from "./profile-build-client";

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

test("profile build content renders queued run response", () => {
  const html = renderProfileBuildContent({ state: readyState(), startResult: startResponse() });

  expect(html).toContain("Build queued");
  expect(html).toContain("profile_build_run_web");
  expect(html).toContain("prepare_build: queued");
  expect(html).toContain("start_profile_build");
});

test("profile build content renders API error state", () => {
  const html = renderToStaticMarkup(
    <ProfileBuildContent
      isStarting={false}
      onStartBuild={vi.fn()}
      startResult={undefined}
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
  startResult
}: {
  startResult?: StartProfileBuildResponse;
  state: ProfileBuildReadyState;
}): string {
  return renderToStaticMarkup(
    <ProfileBuildContent
      isStarting={false}
      onStartBuild={vi.fn()}
      startResult={startResult}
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
