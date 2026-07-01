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
      responseStatuses: {},
      traceState: unavailableTraceState()
    }
  });

  expect(html).toContain("Persona Chat");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Active version #2");
  expect(html).toContain("Memory context");
  expect(html).toContain("No messages yet.");
  expect(html).toContain("Message");
  expect(html).toContain("Send message");
  expect(html).not.toContain("commit_active_2");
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
      },
      traceState: unavailableTraceState()
    }
  });

  expect(html).toContain("You");
  expect(html).toContain("How would Alice respond?");
  expect(html).toContain("Persona Agent reply pending");
  expect(html).toContain("Reply status proof appears after the Persona Agent response is saved.");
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
      },
      traceState: readyTraceState()
    }
  });

  expect(html).toContain("Persona Agent");
  expect(html).toContain("Persona reply.");
  expect(html).toContain("Persona Agent reply completed");
  expect(html).toContain("Reply status proof");
  expect(html).toContain("Status before final response");
  expect(html).toContain("Saved replyStatus matches tool output");
  expect(html).toContain("1 ProfileBlock used");
  expect(html).toContain("/workspaces/workspace_chat_test/trace/chat/chat_session_1/chat_message_user");
  expect(html).toContain("Open Trace");
  expect(html).not.toContain("profile_block_role");
});

test("persona chat session content renders all backend reply status chips", () => {
  const clarification = chatMessage({ sender: "persona_agent", text: "Which topic?", replyStatus: "needs_clarification" });
  const insufficient = chatMessage({ sender: "persona_agent", text: "I do not know yet.", replyStatus: "insufficient_profile" });
  const html = renderPersonaChatSessionContent({
    state: {
      status: "ready",
      detail: sessionDetail(),
      importOwnerRoles: workspaceRoles(),
      messages: [clarification, insufficient],
      responseStatuses: {},
      traceState: unavailableTraceState()
    }
  });

  expect(html).toContain("needs clarification");
  expect(html).toContain("insufficient profile");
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
      responseStatuses: {},
      traceState: unavailableTraceState()
    },
    disablePortalForServerRender: true
  });

  expect(html).toContain("Import chat to memory?");
  expect(html).toContain("Imported user messages may update the selected user-owned profile and user-owned RelationshipMemory.");
  expect(html).toContain("Persona Agent messages are context only and cannot update the simulated target profile.");
  expect(html).toContain("Import enters the source and Profile Build workflow.");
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
      responseStatuses: {},
      traceState: unavailableTraceState()
    }
  });

  expect(html).toContain("Chat transcript source created");
  expect(html).toContain("agent_chat_transcript");
  expect(html).toContain("Queued Profile Build");
  expect(html).toContain("2 transcript messages");
  expect(html).not.toContain("source_chat_import_1");
  expect(html).not.toContain("profile_build_run_1");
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
  disablePortalForServerRender = false,
  messageText = "",
  requestState = { status: "idle" },
  selectedImportOwnerRoleId = "role_user_owner",
  state
}: {
  disablePortalForServerRender?: boolean;
  importState?: Parameters<typeof PersonaChatSessionContent>[0]["importState"];
  messageText?: string;
  requestState?: Parameters<typeof PersonaChatSessionContent>[0]["requestState"];
  selectedImportOwnerRoleId?: string;
  state: Parameters<typeof PersonaChatSessionContent>[0]["state"];
}): string {
  return renderToStaticMarkup(
    <PersonaChatSessionContent
      disablePortalForServerRender={disablePortalForServerRender}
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

// Builds a Trace Console ready state with status-tool and ProfileBlock proof.
function readyTraceState(): Extract<Parameters<typeof PersonaChatSessionContent>[0]["state"], { status: "ready" }>["traceState"] {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    status: "ready",
    data: {
      session: sessionDetail().session,
      messages: [chatMessage({ sender: "user", text: "Hello" }), chatMessage({ sender: "persona_agent", text: "Persona reply.", replyStatus: "answered" })],
      toolCalls: [
        {
          id: "tool_status",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "assess_persona_reply_status",
          toolKind: "reply_status",
          inputSummary: { retrievedProfileBlockCount: 1 },
          outputSummary: { status: "answered" },
          status: "succeeded",
          createdAt: now
        },
        {
          id: "tool_final",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "persona.reply.generate.v1",
          toolKind: "trace",
          inputSummary: { lockedReplyStatus: "answered" },
          outputSummary: { completed: true },
          status: "succeeded",
          createdAt: now
        }
      ],
      traces: [
        {
          id: "chat_trace_1",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          targetRoleIds: ["role_target"],
          usedPersonaCommitIds: ["commit_active_2"],
          usedProfileBlockIds: ["profile_block_role"],
          toolCallTraceIds: ["tool_status", "tool_final"],
          replyStatus: "answered",
          createdAt: now
        }
      ],
      replyStatusAudit: {
        statusToolCallCount: 1,
        personaMessageCount: 1,
        statusToolCallSeenBeforePersonaMessage: true
      },
      issues: []
    }
  };
}

// Builds a Trace Console unavailable state for sessions without saved replies yet.
function unavailableTraceState(): Extract<Parameters<typeof PersonaChatSessionContent>[0]["state"], { status: "ready" }>["traceState"] {
  return {
    status: "unavailable",
    workspaceId: "workspace_chat_test",
    message: "Trace detail unavailable until Persona Agent response is saved."
  };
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
