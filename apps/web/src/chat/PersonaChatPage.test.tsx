// Persona Chat render tests for active-profile target discovery and session states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type { PersonaChatSession, ProfilePreviewResponse, StartPersonaChatSessionResponse } from "@persona-memory/contracts";
import { PersonaChatContent } from "./PersonaChatPage";

test("persona chat content renders no-target empty state", () => {
  const html = renderPersonaChatContent({
    state: {
      status: "ready",
      preview: {
        workspaceId: "workspace_chat_test",
        targetRoles: [],
        emptyStateReason: "no_target_roles",
        roleDisplayNames: {}
      }
    }
  });

  expect(html).toContain("No target Persona Agents");
  expect(html).toContain("/workspaces/workspace_chat_test/roles");
  expect(html).toContain("/workspaces/workspace_chat_test/profile/build");
});

test("persona chat content renders active target and start action", () => {
  const html = renderPersonaChatContent({ state: { status: "ready", preview: activePreview() } });

  expect(html).toContain("Persona Chat");
  expect(html).toContain("Alice Target");
  expect(html).toContain("active profile");
  expect(html).toContain("Active version #2");
  expect(html).not.toContain("commit_active_2");
  expect(html).toContain("Start session");
});

test("persona chat content renders durable session history", () => {
  const html = renderPersonaChatContent({
    sessionListState: { status: "ready", sessions: [chatSession()] },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Session history");
  expect(html).toContain("Alice Target");
  expect(html).toContain("active");
  expect(html).toContain("Open session");
  expect(html).toContain("/workspaces/workspace_chat_test/chat/chat_session_1");
});

test("persona chat content renders no-active-document target without start availability", () => {
  const html = renderPersonaChatContent({
    state: {
      status: "ready",
      preview: {
        workspaceId: "workspace_chat_test",
        targetRoles: [targetRole({ hasActivePersonaDocument: false })],
        selectedTargetRoleId: "role_target",
        emptyStateReason: "target_has_no_active_persona_document",
        roleDisplayNames: { role_target: "Alice Target" }
      }
    }
  });

  expect(html).toContain("Alice Target");
  expect(html).toContain("no profile");
  expect(html).toContain("Build a target PersonaDocument before starting chat.");
  expect(html).toContain("Open Profile Build");
});

test("persona chat content renders started session state", () => {
  const html = renderPersonaChatContent({
    sessionState: { status: "started", result: startSessionResponse() },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Session ready");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Active version #2");
  expect(html).not.toContain("commit_active_2");
  expect(html).toContain("Open Chat");
  expect(html).toContain("/workspaces/workspace_chat_test/chat/chat_session_1");
  expect(html).toContain("/workspaces/workspace_chat_test/trace");
});

test("persona chat content renders API error state", () => {
  const html = renderPersonaChatContent({
    state: {
      status: "error",
      errorCode: "API_DEPENDENCY_MISSING",
      message: "Persona Chat service is not configured.",
      statusCode: 503
    }
  });

  expect(html).toContain("API_DEPENDENCY_MISSING");
  expect(html).toContain("Persona Chat service is not configured.");
});

// Renders Persona Chat content with default no-op callbacks.
function renderPersonaChatContent({
  sessionListState = { status: "ready", sessions: [] },
  sessionState = { status: "idle" },
  state
}: {
  sessionListState?: Parameters<typeof PersonaChatContent>[0]["sessionListState"];
  sessionState?: Parameters<typeof PersonaChatContent>[0]["sessionState"];
  state: Parameters<typeof PersonaChatContent>[0]["state"];
}): string {
  return renderToStaticMarkup(
    <PersonaChatContent
      onStartSession={vi.fn()}
      sessionListState={sessionListState}
      sessionState={sessionState}
      state={state}
      workspaceId="workspace_chat_test"
    />
  );
}

// Builds a Profile Preview response with one active target.
function activePreview(): ProfilePreviewResponse {
  return {
    workspaceId: "workspace_chat_test",
    targetRoles: [targetRole({ hasActivePersonaDocument: true })],
    selectedTargetRoleId: "role_target",
    roleDisplayNames: { role_target: "Alice Target" }
  };
}

// Builds one target role fixture.
function targetRole({ hasActivePersonaDocument }: { hasActivePersonaDocument: boolean }): ProfilePreviewResponse["targetRoles"][number] {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    id: "role_target",
    workspaceId: "workspace_chat_test",
    displayName: "Alice Target",
    note: "Owns the target profile",
    hasActivePersonaDocument,
    ...(hasActivePersonaDocument
      ? {
          activeCommitId: "commit_active_2",
          activeCommitNumber: 2,
          activeCommitCreatedAt: now
        }
      : {}),
    createdAt: now,
    updatedAt: now
  };
}

// Builds one persisted chat session fixture.
function chatSession(): PersonaChatSession {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    id: "chat_session_1",
    workspaceId: "workspace_chat_test",
    personaAgentId: "persona_agent_1",
    targetRoleId: "role_target",
    defaultCommitId: "commit_active_2",
    status: "active",
    title: "Planning check-in",
    createdAt: now,
    updatedAt: now
  };
}

// Builds one session start response fixture.
function startSessionResponse(): StartPersonaChatSessionResponse {
  const now = "2026-07-01T00:00:00.000Z";
  const target = targetRole({ hasActivePersonaDocument: true });

  return {
    session: {
      id: "chat_session_1",
      workspaceId: "workspace_chat_test",
      personaAgentId: "persona_agent_1",
      targetRoleId: "role_target",
      defaultCommitId: "commit_active_2",
      status: "active",
      createdAt: now,
      updatedAt: now
    },
    targetRole: target,
    activeCommitId: "commit_active_2"
  };
}
