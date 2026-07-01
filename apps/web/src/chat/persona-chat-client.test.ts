// Persona Chat client tests for session start request wiring and response parsing.
import { expect, test, vi } from "vitest";
import {
  buildPersonaChatMessagesPath,
  buildPersonaChatResponseStatusPath,
  buildPersonaChatSessionDetailPath,
  buildPersonaChatSessionPath,
  getPersonaChatResponseStatus,
  getPersonaChatSessionDetail,
  listPersonaChatMessages,
  listPersonaChatSessions,
  sendPersonaChatMessage,
  startPersonaChatSession
} from "./persona-chat-client";

test("builds persona chat session path", () => {
  expect(buildPersonaChatSessionPath("workspace chat")).toBe("/api/workspaces/workspace%20chat/persona-chat/sessions");
  expect(buildPersonaChatSessionDetailPath("workspace chat", "session 1")).toBe(
    "/api/workspaces/workspace%20chat/persona-chat/sessions/session%201"
  );
  expect(buildPersonaChatMessagesPath("workspace chat", "session 1")).toBe(
    "/api/workspaces/workspace%20chat/persona-chat/sessions/session%201/messages"
  );
  expect(buildPersonaChatResponseStatusPath("workspace chat", "session 1", "message 1")).toBe(
    "/api/workspaces/workspace%20chat/persona-chat/sessions/session%201/messages/message%201/response-status"
  );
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

test("loads persona chat sessions through same-origin API", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ sessions: [startSessionResponse().session] }));
  const result = await listPersonaChatSessions("workspace_chat_test", { apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_chat_test/persona-chat/sessions");
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).method).toBe("GET");
  expect(result).toMatchObject({ sessions: [{ id: "chat_session_1" }] });
});

test("loads persona chat session detail and messages through same-origin API", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      jsonResponse({
        session: startSessionResponse().session,
        targetRole: startSessionResponse().targetRole,
        defaultCommitId: "commit_active_1",
        activeCommitNumber: 1,
        activeCommitCreatedAt: "2026-07-01T00:00:00.000Z"
      })
    )
    .mockResolvedValueOnce(
      jsonResponse({
        messages: [
          {
            id: "chat_message_1",
            sessionId: "chat_session_1",
            sender: "user",
            text: "Hello",
            createdAt: "2026-07-01T00:00:00.000Z"
          }
        ]
      })
    );
  const detail = await getPersonaChatSessionDetail("workspace_chat_test", "chat_session_1", { apiBaseUrl: "http://api.test", fetcher });
  const messages = await listPersonaChatMessages("workspace_chat_test", "chat_session_1", { apiBaseUrl: "http://api.test", fetcher });

  expect(detail).toMatchObject({ session: { id: "chat_session_1" }, targetRole: { displayName: "Alice Target" } });
  expect(messages).toMatchObject({ messages: [{ id: "chat_message_1", sender: "user" }] });
});

test("sends persona chat message and reads response status", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(sendMessageResponse())).mockResolvedValueOnce(
    jsonResponse({
      sessionId: "chat_session_1",
      userMessageId: "chat_message_1",
      status: "pending"
    })
  );
  const sent = await sendPersonaChatMessage(
    "workspace_chat_test",
    "chat_session_1",
    { messageText: "Hello" },
    { apiBaseUrl: "http://api.test", fetcher }
  );
  const status = await getPersonaChatResponseStatus("workspace_chat_test", "chat_session_1", "chat_message_1", {
    apiBaseUrl: "http://api.test",
    fetcher
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_chat_test/persona-chat/sessions/chat_session_1/messages");
  expect(JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body))).toEqual({ messageText: "Hello" });
  expect(sent).toMatchObject({ message: { id: "chat_message_1" }, responseStatus: { status: "pending" } });
  expect(status).toMatchObject({ status: "pending" });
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

// Builds a successful Persona Chat message send response fixture.
function sendMessageResponse() {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    message: {
      id: "chat_message_1",
      sessionId: "chat_session_1",
      sender: "user",
      text: "Hello",
      createdAt: now
    },
    responseStatus: {
      sessionId: "chat_session_1",
      userMessageId: "chat_message_1",
      status: "pending"
    },
    outbox: {
      id: "outbox_1",
      queueName: "chat-response",
      jobName: "generate_persona_chat_reply",
      jobId: "pm_chat_response_hash",
      idempotencyKey: "chat:chat_session_1:chat_message_1"
    }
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
