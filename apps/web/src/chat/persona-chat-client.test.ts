// Persona Chat client tests for session start request wiring and response parsing.
import { expect, test, vi } from "vitest";
import {
  buildChatTranscriptImportPath,
  buildPersonaChatMessagesPath,
  buildPersonaChatResponseStatusPath,
  buildPersonaChatSessionDetailPath,
  buildPersonaChatSessionPath,
  buildWorkspaceRolesPath,
  decideChatResponsePollAction,
  getPersonaChatResponseStatus,
  getPersonaChatSessionDetail,
  importPersonaChatTranscript,
  listPersonaChatMessages,
  listPersonaChatSessions,
  listWorkspaceRolesForChat,
  sendPersonaChatMessage,
  shouldPollPersonaChatResponse,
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
  expect(buildWorkspaceRolesPath("workspace chat")).toBe("/api/workspaces/workspace%20chat/roles");
  expect(buildChatTranscriptImportPath("workspace chat")).toBe("/api/workspaces/workspace%20chat/chat-transcript-imports");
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

test("passes the session identity through the start request body", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(startSessionResponse()));
  await startPersonaChatSession(
    "workspace_chat_test",
    { targetRoleId: "role_target", defaultCommitId: "commit_active_1", interlocutorMode: "roleplay", counterpartRoleId: "role_boss" },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
    targetRoleId: "role_target",
    defaultCommitId: "commit_active_1",
    interlocutorMode: "roleplay",
    counterpartRoleId: "role_boss"
  });
});

test("omits the counterpart role from the start body for a self session", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(startSessionResponse()));
  await startPersonaChatSession(
    "workspace_chat_test",
    { targetRoleId: "role_target", interlocutorMode: "self" },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
    targetRoleId: "role_target",
    interlocutorMode: "self"
  });
});

test("polls only pending persona chat response statuses", () => {
  expect(shouldPollPersonaChatResponse("pending")).toBe(true);
  expect(shouldPollPersonaChatResponse("completed")).toBe(false);
  expect(shouldPollPersonaChatResponse("failed")).toBe(false);
});

test("decides chat response poll actions from status results", () => {
  expect(
    decideChatResponsePollAction({ sessionId: "chat_session_1", userMessageId: "chat_message_user", status: "pending" })
  ).toEqual({ action: "reschedule" });

  const failedStatus = {
    sessionId: "chat_session_1",
    userMessageId: "chat_message_user",
    status: "failed" as const,
    failureCode: "WORKER_RETRYABLE_PROVIDER"
  };
  expect(decideChatResponsePollAction(failedStatus)).toEqual({ action: "apply_failed", responseStatus: failedStatus });

  expect(
    decideChatResponsePollAction({ sessionId: "chat_session_1", userMessageId: "chat_message_user", status: "completed" })
  ).toEqual({ action: "reload_conversation" });

  expect(
    decideChatResponsePollAction({ status: "error", errorCode: "CHAT_STATUS_UNAVAILABLE", message: "Status route failed." })
  ).toEqual({ action: "stop" });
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
            channel: "chat",
            content: { kind: "text", text: "Hello" },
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

test("loads workspace roles for explicit chat import owner selection", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      roles: [
        {
          id: "role_owner",
          workspaceId: "workspace_chat_test",
          displayName: "User Owner",
          aliases: [],
          profileClass: "target",
          note: "Owns memory",
          createdAt: "2026-07-01T00:00:00.000Z",
          updatedAt: "2026-07-01T00:00:00.000Z"
        }
      ]
    })
  );
  const result = await listWorkspaceRolesForChat("workspace_chat_test", { apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_chat_test/roles");
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).method).toBe("GET");
  expect(result).toMatchObject({ roles: [{ id: "role_owner", profileClass: "target" }] });
});

test("imports persona chat transcript through same-origin API", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(chatTranscriptImportResponse()));
  const result = await importPersonaChatTranscript(
    "workspace_chat_test",
    {
      sessionId: "chat_session_1",
      allowedUpdateOwnerRoleId: "role_owner",
      policyVersion: "persona-memory-v10-p0",
      promptVersion: "prompt.agent-chat-import.v1"
    },
    { apiBaseUrl: "http://api.test", fetcher }
  );

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/workspaces/workspace_chat_test/chat-transcript-imports");
  expect(JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body))).toEqual({
    sessionId: "chat_session_1",
    allowedUpdateOwnerRoleId: "role_owner",
    policyVersion: "persona-memory-v10-p0",
    promptVersion: "prompt.agent-chat-import.v1"
  });
  expect(result).toMatchObject({
    transcriptSource: { sourceKind: "agent_chat_transcript", allowedUpdateOwnerRoleId: "role_owner" },
    sourceDocument: { id: "source_chat_import_1", sourceKind: "agent_chat_transcript" },
    profileBuild: { run: { status: "queued", targetRoleIds: ["role_owner"] } }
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

// Builds a successful Persona Chat message send response fixture.
function sendMessageResponse() {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    message: {
      id: "chat_message_1",
      sessionId: "chat_session_1",
      sender: "user",
      channel: "chat",
      content: { kind: "text", text: "Hello" },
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

// Builds a successful explicit chat transcript import response fixture.
function chatTranscriptImportResponse() {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    transcriptSource: {
      sourceKind: "agent_chat_transcript",
      workspaceId: "workspace_chat_test",
      sessionId: "chat_session_1",
      importPolicy: "user_messages_only_with_agent_context",
      allowedUpdateOwnerRoleId: "role_owner",
      createdAt: now
    },
    sourceDocument: {
      id: "source_chat_import_1",
      workspaceId: "workspace_chat_test",
      sourceKind: "agent_chat_transcript",
      filename: "chat-chat_session_1.jsonl",
      rawTextHash: "sha256:abc",
      retentionPolicy: "discard_after_successful_merge",
      parseStatus: "parsed",
      lifecycleStatus: "staged",
      createdAt: now
    },
    speakerBindings: [
      {
        id: "speaker_binding_1",
        workspaceId: "workspace_chat_test",
        sourceDocumentId: "source_chat_import_1",
        sourceSpeakerId: "source_speaker_user",
        workspaceRoleId: "role_owner",
        action: "bind_existing_target",
        status: "confirmed",
        confirmedByUser: true,
        updatedAt: now
      }
    ],
    canonicalMessageCount: 2,
    profileBuild: {
      run: {
        id: "profile_build_run_1",
        workspaceId: "workspace_chat_test",
        sourceDocumentIds: ["source_chat_import_1"],
        targetRoleIds: ["role_owner"],
        contextRoleIds: ["role_target"],
        otherRoleIds: [],
        status: "queued",
        policyVersion: "persona-memory-v10-p0",
        promptVersion: "prompt.agent-chat-import.v1",
        resultSummary: {},
        warnings: [],
        createdAt: now,
        updatedAt: now
      },
      steps: [
        {
          id: "profile_step_prepare",
          workspaceId: "workspace_chat_test",
          profileBuildRunId: "profile_build_run_1",
          stepName: "prepare_build",
          status: "succeeded",
          inputRef: {},
          outputSummary: {},
          createdAt: now
        }
      ],
      outbox: {
        id: "outbox_1",
        queueName: "profile-build",
        jobName: "start_profile_build",
        jobId: "pm_profile_build_hash"
      }
    },
    importPolicy: "user_messages_only_with_agent_context"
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
