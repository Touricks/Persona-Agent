// Persona Chat client tests for session start request wiring and response parsing.
import { expect, test, vi } from "vitest";
import { buildPersonaChatSessionPath, startPersonaChatSession } from "./persona-chat-client";

test("builds persona chat session path", () => {
  expect(buildPersonaChatSessionPath("workspace chat")).toBe("/api/workspaces/workspace%20chat/persona-chat/sessions");
});

test("starts persona chat session through same-origin API", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(startSessionResponse()));
  const result = await startPersonaChatSession(
    "workspace_chat_test",
    { targetRoleId: "role_target", defaultCommitId: "commit_active_1" },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_chat_test/persona-chat/sessions");
  expect(JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
    targetRoleId: "role_target",
    defaultCommitId: "commit_active_1"
  });
  expect(result).toMatchObject({
    activeCommitId: "commit_active_1",
    session: { id: "chat_session_1" }
  });
});

test("maps persona chat API errors", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "PERSONA_CHAT_TARGET_NOT_READY",
          message: "Target role has no active PersonaDocument.",
          requestId: "req-chat"
        }
      },
      400
    )
  );
  const result = await startPersonaChatSession("workspace_chat_test", { targetRoleId: "role_target" }, { apiBaseUrl: "http://api.test", fetcher });

  expect(result).toMatchObject({
    status: "error",
    errorCode: "PERSONA_CHAT_TARGET_NOT_READY",
    message: "Target role has no active PersonaDocument.",
    statusCode: 400
  });
});

// Builds a successful Persona Chat session start response fixture.
function startSessionResponse() {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    session: {
      id: "chat_session_1",
      workspaceId: "workspace_chat_test",
      personaAgentId: "persona_agent_1",
      targetRoleId: "role_target",
      defaultCommitId: "commit_active_1",
      status: "active",
      createdAt: now,
      updatedAt: now
    },
    targetRole: {
      id: "role_target",
      workspaceId: "workspace_chat_test",
      displayName: "Alice Target",
      note: "Owns profile",
      hasActivePersonaDocument: true,
      activeCommitId: "commit_active_1",
      activeCommitNumber: 1,
      activeCommitCreatedAt: now,
      createdAt: now,
      updatedAt: now
    },
    activeCommitId: "commit_active_1"
  };
}

// Creates a JSON fetch response for mocked client calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
