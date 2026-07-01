// Persona Chat session detail render tests for durable messages and pending response states.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type {
  AgentChatTranscriptImportResult,
  PersonaChatMessage,
  PersonaChatResponseStatus,
  PersonaChatSessionDetailResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { PersonaChatSessionContent } from "./PersonaChatSessionPage";

test("persona chat session content renders empty durable session state", () => {
  const html = renderPersonaChatSessionContent({
    state: {
      status: "ready",
      detail: sessionDetail(),
      importOwnerRoles: workspaceRoles(),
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
  expect(html).not.toContain("Import this chat to memory");
});

test("persona chat session content renders user message and pending status without fake reply", () => {
  const userMessage = chatMessage({ sender: "user", text: "How would Alice respond?" });
  const html = renderPersonaChatSessionContent({
    state: {
      status: "ready",
      detail: sessionDetail(),
      importOwnerRoles: workspaceRoles(),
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
  expect(html).toContain("Memory import");
  expect(html).toContain("Ordinary chat does not update memory automatically.");
  expect(html).toContain("Memory owner");
  expect(html).toContain("User Owner");
  expect(html).toContain("Import this chat to memory");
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
      importOwnerRoles: workspaceRoles(),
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

test("persona chat session content renders import confirmation policy dialog", () => {
  const userMessage = chatMessage({ sender: "user", text: "Hello" });
  const html = renderPersonaChatSessionContent({
    importState: { status: "confirming" },
    state: {
      status: "ready",
      detail: sessionDetail(),
      importOwnerRoles: workspaceRoles(),
      messages: [userMessage],
      responseStatuses: {}
    }
  });

  expect(html).toContain("Import chat to memory?");
  expect(html).toContain("can update only your own profile or your relationship memory");
  expect(html).toContain("Memory owner: User Owner");
  expect(html).toContain("Confirm import");
});

test("persona chat session content renders import success source and workflow links", () => {
  const userMessage = chatMessage({ sender: "user", text: "Hello" });
  const html = renderPersonaChatSessionContent({
    importState: { status: "succeeded", result: chatTranscriptImportResult() },
    state: {
      status: "ready",
      detail: sessionDetail(),
      importOwnerRoles: workspaceRoles(),
      messages: [userMessage],
      responseStatuses: {}
    }
  });

  expect(html).toContain("sourceDocumentId source_chat_import_1");
  expect(html).toContain("agent_chat_transcript");
  expect(html).toContain("Open Profile Build");
  expect(html).toContain("/workspaces/workspace_chat_test/profile/build");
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
  importState = { status: "idle" },
  messageText = "",
  requestState = { status: "idle" },
  selectedImportOwnerRoleId = "role_user_owner",
  state
}: {
  importState?: Parameters<typeof PersonaChatSessionContent>[0]["importState"];
  messageText?: string;
  requestState?: Parameters<typeof PersonaChatSessionContent>[0]["requestState"];
  selectedImportOwnerRoleId?: string;
  state: Parameters<typeof PersonaChatSessionContent>[0]["state"];
}): string {
  return renderToStaticMarkup(
    <PersonaChatSessionContent
      importState={importState}
      messageText={messageText}
      onCancelImport={vi.fn()}
      onConfirmImport={vi.fn()}
      onImportOwnerRoleIdChange={vi.fn()}
      onMessageTextChange={vi.fn()}
      onOpenImport={vi.fn()}
      onSubmit={vi.fn()}
      requestState={requestState}
      selectedImportOwnerRoleId={selectedImportOwnerRoleId}
      sessionId="chat_session_1"
      state={state}
      workspaceId="workspace_chat_test"
    />
  );
}

// Builds workspace role fixtures for import owner selection.
function workspaceRoles(): WorkspaceRole[] {
  const now = "2026-07-01T00:00:00.000Z";

  return [
    {
      id: "role_target",
      workspaceId: "workspace_chat_test",
      displayName: "Alice Target",
      aliases: [],
      profileClass: "target",
      note: "Persona target",
      createdAt: now,
      updatedAt: now
    },
    {
      id: "role_user_owner",
      workspaceId: "workspace_chat_test",
      displayName: "User Owner",
      aliases: [],
      profileClass: "target",
      note: "Owns user memory",
      createdAt: now,
      updatedAt: now
    }
  ];
}

// Builds one successful chat transcript import result fixture.
function chatTranscriptImportResult(): AgentChatTranscriptImportResult {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    transcriptSource: {
      sourceKind: "agent_chat_transcript",
      workspaceId: "workspace_chat_test",
      sessionId: "chat_session_1",
      importPolicy: "user_messages_only_with_agent_context",
      allowedUpdateOwnerRoleId: "role_user_owner",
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
    speakerBindings: [],
    canonicalMessageCount: 2,
    profileBuild: {
      run: {
        id: "profile_build_run_1",
        workspaceId: "workspace_chat_test",
        sourceDocumentIds: ["source_chat_import_1"],
        targetRoleIds: ["role_user_owner"],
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
      steps: [],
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
