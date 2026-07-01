// Persona Chat session detail render tests for durable messages and pending response states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type {
  PersonaChatMessage,
  PersonaChatResponseStatus,
  PersonaChatSessionDetailResponse
} from "@persona-memory/contracts";
import { PersonaChatSessionContent } from "./PersonaChatSessionPage";

test("persona chat session content renders empty durable session state", () => {
  const html = renderPersonaChatSessionContent({
    state: {
      status: "ready",
      detail: sessionDetail(),
      messages: [],
      responseStatuses: {}
    }
  });

  expect(html).toContain("Persona Chat Session");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Commit #2");
  expect(html).toContain("No messages yet.");
  expect(html).toContain("Message");
  expect(html).toContain("Send message");
  expect(html).not.toContain("Persona reply.");
});

test("persona chat session content renders user message and pending status without fake reply", () => {
  const userMessage = chatMessage({ sender: "user", text: "How would Alice respond?" });
  const html = renderPersonaChatSessionContent({
    state: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage],
      responseStatuses: {
        [userMessage.id]: {
          sessionId: "chat_session_1",
          userMessageId: userMessage.id,
          status: "pending"
        }
      }
    }
  });

  expect(html).toContain("You");
  expect(html).toContain("How would Alice respond?");
  expect(html).toContain("Persona Agent reply pending");
  expect(html).not.toContain("Persona reply.");
});

test("persona chat session content renders completed persona reply when persisted", () => {
  const userMessage = chatMessage({ sender: "user", text: "Hello" });
  const personaMessage = chatMessage({ sender: "persona_agent", text: "Persona reply.", replyStatus: "answered" });
  const responseStatus: PersonaChatResponseStatus = {
    sessionId: "chat_session_1",
    userMessageId: userMessage.id,
    status: "completed",
    personaMessageId: personaMessage.id,
    traceId: "chat_trace_1"
  };
  const html = renderPersonaChatSessionContent({
    state: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage, personaMessage],
      responseStatuses: {
        [userMessage.id]: responseStatus
      }
    }
  });

  expect(html).toContain("Persona Agent");
  expect(html).toContain("Persona reply.");
  expect(html).toContain("Persona Agent reply completed");
  expect(html).toContain("/workspaces/workspace_chat_test/trace/chat/chat_session_1/chat_message_user");
  expect(html).toContain("Open Trace");
});

test("persona chat session content renders API error state", () => {
  const html = renderPersonaChatSessionContent({
    state: {
      status: "error",
      errorCode: "CHAT_SESSION_NOT_FOUND",
      message: "Persona Chat session was not found.",
      statusCode: 404
    }
  });

  expect(html).toContain("CHAT_SESSION_NOT_FOUND");
  expect(html).toContain("Persona Chat session was not found.");
});

// Renders Persona Chat session content with default no-op callbacks.
function renderPersonaChatSessionContent({
  messageText = "",
  requestState = { status: "idle" },
  state
}: {
  messageText?: string;
  requestState?: Parameters<typeof PersonaChatSessionContent>[0]["requestState"];
  state: Parameters<typeof PersonaChatSessionContent>[0]["state"];
}): string {
  return renderToStaticMarkup(
    <PersonaChatSessionContent
      messageText={messageText}
      onMessageTextChange={vi.fn()}
      onSubmit={vi.fn()}
      requestState={requestState}
      sessionId="chat_session_1"
      state={state}
      workspaceId="workspace_chat_test"
    />
  );
}

// Builds one session detail fixture.
function sessionDetail(): PersonaChatSessionDetailResponse {
  const now = "2026-07-01T00:00:00.000Z";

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
    targetRole: {
      id: "role_target",
      workspaceId: "workspace_chat_test",
      displayName: "Alice Target",
      note: "Owns the target profile",
      hasActivePersonaDocument: true,
      activeCommitId: "commit_active_2",
      activeCommitNumber: 2,
      activeCommitCreatedAt: now,
      createdAt: now,
      updatedAt: now
    },
    defaultCommitId: "commit_active_2",
    activeCommitNumber: 2,
    activeCommitCreatedAt: now
  };
}

// Builds one chat message fixture.
function chatMessage({
  replyStatus,
  sender,
  text
}: {
  replyStatus?: PersonaChatMessage["replyStatus"];
  sender: PersonaChatMessage["sender"];
  text: string;
}): PersonaChatMessage {
  return {
    id: sender === "user" ? "chat_message_user" : "chat_message_persona_agent",
    sessionId: "chat_session_1",
    sender,
    text,
    ...(replyStatus === undefined ? {} : { replyStatus }),
    createdAt: "2026-07-01T00:00:00.000Z"
  };
}
