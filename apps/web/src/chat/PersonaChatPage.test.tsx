// Persona Chat render tests for contact-driven conversation layout.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import type {
  AgentChatTranscriptImportResult,
  PersonaChatMessage,
  PersonaChatResponseStatus,
  PersonaChatSession,
  ProfilePreviewResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { PersonaChatContent, derivePendingPoll } from "./PersonaChatPage";

test("derives pending poll target from the newest pending user message", () => {
  const pendingState = {
    status: "ready" as const,
    messages: [chatMessage({ sender: "user", text: "Hi" })],
    responseStatuses: {
      chat_message_user: { sessionId: "chat_session_1", userMessageId: "chat_message_user", status: "pending" as const }
    },
    session: chatSession(),
    targetRole: targetRole({ hasActivePersonaDocument: true }),
    traceState: readyTraceState()
  };
  expect(derivePendingPoll(pendingState)).toEqual({ sessionId: "chat_session_1", userMessageId: "chat_message_user" });

  const completedState = {
    ...pendingState,
    responseStatuses: { chat_message_user: responseStatus("chat_message_user") }
  };
  expect(derivePendingPoll(completedState)).toBeUndefined();

  expect(derivePendingPoll({ status: "loading" })).toBeUndefined();
  expect(
    derivePendingPoll({
      status: "ready",
      messages: pendingState.messages,
      responseStatuses: pendingState.responseStatuses,
      targetRole: pendingState.targetRole,
      traceState: pendingState.traceState
    })
  ).toBeUndefined();
});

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

  expect(html).toContain("No Persona contacts yet");
  expect(html).toContain("/workspaces/workspace_chat_test/roles");
  expect(html).toContain("/workspaces/workspace_chat_test/profile/build");
});

test("persona chat content renders active contact, empty thread, composer, and memory context", () => {
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      messages: [],
      responseStatuses: {},
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Persona contacts");
  expect(html).toContain("Alice Target");
  expect(html).toContain("Ready");
  expect(html).toContain("Start chatting with this persona");
  expect(html).toContain("Message");
  expect(html).toContain("Send");
  expect(html).toContain("Reply status");
  expect(html).toContain("No reply yet");
  expect(html).toContain("Memory used");
  expect(html).toContain("No memory sections used yet");
  expect(html).toContain("Version #2");
  expect(html).toContain("Import chat into memory");
  expect(html).toContain("At least one message before importing.");
  expect(html).not.toContain("Start session");
  expect(html).not.toContain("Session history");
  expect(html).not.toContain("Product API");
  expect(html).not.toContain("commit_active_2");
});

test("persona chat content renders current thread and trace-backed memory sections", () => {
  const userMessage = chatMessage({ sender: "user", text: "How would Alice respond?" });
  const personaMessage = chatMessage({ sender: "persona_agent", text: "Persona reply.", replyStatus: "answered" });
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage, personaMessage],
      responseStatuses: {
        [userMessage.id]: responseStatus(userMessage.id)
      },
      session: chatSession(),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: readyTraceState()
    },
    sessionListState: { status: "ready", sessions: [chatSession()] },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("How would Alice respond?");
  expect(html).toContain("Persona reply.");
  expect(html).toContain("Persona reply completed");
  expect(html).toContain("answered");
  expect(html).toContain("Role &amp; Identity");
  expect(html).toContain("Relationships");
  expect(html).toContain("Memory owner: User Owner");
  expect(html).toContain("Import chat into memory");
  expect(html).not.toContain("Open session");
  expect(html).not.toContain("Session history");
  expect(html).not.toContain("Product API");
});

test("persona chat content warns when a persona reply is unusually long", () => {
  const userMessage = chatMessage({ sender: "user", text: "Tell me how you see this." });
  const personaMessage = chatMessage({
    sender: "persona_agent",
    text: "One. Two. Three. Four. Five. Six. Seven.",
    replyStatus: "answered"
  });
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage, personaMessage],
      responseStatuses: {
        [userMessage.id]: responseStatus(userMessage.id)
      },
      session: chatSession(),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: readyTraceState()
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Reply is unusually long for one turn.");
  expect(html).toContain("Review Trace before relying on it.");
});

test("persona chat content renders import confirmation without exposing backend DTO fields", () => {
  const userMessage = chatMessage({ sender: "user", text: "Hello" });
  const html = renderPersonaChatContent({
    disablePortalForServerRender: true,
    conversationState: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage],
      responseStatuses: {},
      session: chatSession(),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    importState: { status: "confirming" },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Import chat into memory?");
  expect(html).toContain("Only your side of this conversation becomes a new memory source.");
  expect(html).toContain("The persona reply is context only and will not change that persona&#x27;s profile.");
  expect(html).toContain("Memory owner: User Owner");
  expect(html).toContain("Confirm import");
  expect(html).not.toContain("allowedUpdateOwnerRoleId");
  expect(html).not.toContain("policyVersion");
  expect(html).not.toContain("promptVersion");
});

test("persona chat content renders import success as product state", () => {
  const userMessage = chatMessage({ sender: "user", text: "Hello" });
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage],
      responseStatuses: {},
      session: chatSession(),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    importState: { status: "succeeded", result: chatTranscriptImportResult() },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Chat imported into memory");
  expect(html).toContain("New memory source");
  expect(html).toContain("Profile Build queued");
  expect(html).toContain("2 messages");
  expect(html).not.toContain("source_chat_import_1");
  expect(html).not.toContain("agent_chat_transcript");
  expect(html).not.toContain("user_messages_only_with_agent_context");
});

test("persona chat content renders no-active-document contact without chat availability", () => {
  const html = renderPersonaChatContent({
    selectedTargetRoleId: "role_target",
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
  expect(html).toContain("No profile yet");
  expect(html).toContain("Build this persona before chatting");
  expect(html).toContain("A saved profile version is required");
  expect(html).toContain("Open Profile Build");
  expect(html).not.toContain("PersonaDocument");
  expect(html).not.toContain("Start session");
});

test("persona chat content renders contact search empty state", () => {
  const html = renderPersonaChatContent({
    contactSearch: "Missing",
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("No matching contacts found");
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

  expect(html).toContain("Chat contacts unavailable");
  expect(html).toContain("Persona Chat service is not configured.");
  expect(html).not.toContain("API_DEPENDENCY_MISSING");
});

// Renders Persona Chat content with default no-op callbacks.
function renderPersonaChatContent({
  contactSearch = "",
  conversationState = { status: "idle" },
  disablePortalForServerRender = false,
  importOwnerRolesState = { status: "ready", roles: workspaceRoles() },
  importState = { status: "idle" },
  messageText = "",
  requestState = { status: "idle" },
  selectedImportOwnerRoleId = "role_user_owner",
  selectedTargetRoleId = "role_target",
  sessionListState = { status: "ready", sessions: [] },
  state
}: {
  contactSearch?: string;
  conversationState?: Parameters<typeof PersonaChatContent>[0]["conversationState"];
  disablePortalForServerRender?: boolean;
  importOwnerRolesState?: Parameters<typeof PersonaChatContent>[0]["importOwnerRolesState"];
  importState?: Parameters<typeof PersonaChatContent>[0]["importState"];
  messageText?: string;
  requestState?: Parameters<typeof PersonaChatContent>[0]["requestState"];
  selectedImportOwnerRoleId?: string;
  selectedTargetRoleId?: string;
  sessionListState?: Parameters<typeof PersonaChatContent>[0]["sessionListState"];
  state: Parameters<typeof PersonaChatContent>[0]["state"];
}): string {
  return renderToStaticMarkup(
    <PersonaChatContent
      contactSearch={contactSearch}
      conversationState={conversationState}
      disablePortalForServerRender={disablePortalForServerRender}
      importOwnerRolesState={importOwnerRolesState}
      importState={importState}
      messageText={messageText}
      onCancelImport={vi.fn()}
      onContactSearchChange={vi.fn()}
      onConfirmImport={vi.fn()}
      onImportOwnerRoleIdChange={vi.fn()}
      onMessageTextChange={vi.fn()}
      onOpenImport={vi.fn()}
      onSelectTarget={vi.fn()}
      onSubmit={vi.fn()}
      requestState={requestState}
      selectedImportOwnerRoleId={selectedImportOwnerRoleId}
      selectedTargetRoleId={selectedTargetRoleId}
      sessionListState={sessionListState}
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
      note: "Owns imported user memory",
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

// Builds one conversation detail fixture.
function sessionDetail(): NonNullable<Extract<Parameters<typeof PersonaChatContent>[0]["conversationState"], { status: "ready" }>["detail"]> {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    session: chatSession(),
    targetRole: targetRole({ hasActivePersonaDocument: true }),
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

// Builds one completed response status fixture.
function responseStatus(userMessageId: string): PersonaChatResponseStatus {
  return {
    sessionId: "chat_session_1",
    userMessageId,
    status: "completed",
    personaMessageId: "chat_message_persona_agent",
    traceId: "chat_trace_1"
  };
}

// Builds a Trace Console ready state with profile-read section evidence.
function readyTraceState(): Extract<Parameters<typeof PersonaChatContent>[0]["conversationState"], { status: "ready" }>["traceState"] {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    status: "ready",
    data: {
      session: chatSession(),
      messages: [chatMessage({ sender: "user", text: "Hello" }), chatMessage({ sender: "persona_agent", text: "Persona reply.", replyStatus: "answered" })],
      toolCalls: [
        {
          id: "tool_role",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "get_role_profile_block",
          toolKind: "profile_read",
          inputSummary: { section: "role_profile" },
          outputSummary: { profileBlockIds: ["profile_block_role"] },
          status: "succeeded",
          createdAt: now
        },
        {
          id: "tool_relationship",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "get_relationship_profile_block",
          toolKind: "profile_read",
          inputSummary: {},
          outputSummary: { profileBlockIds: ["profile_block_relationship"] },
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
          usedProfileBlockIds: ["profile_block_role", "profile_block_relationship"],
          toolCallTraceIds: ["tool_role", "tool_relationship"],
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

// Builds a Trace Console unavailable state for conversations without saved replies yet.
function unavailableTraceState(): Extract<Parameters<typeof PersonaChatContent>[0]["conversationState"], { status: "ready" }>["traceState"] {
  return {
    status: "unavailable",
    workspaceId: "workspace_chat_test",
    message: "Trace detail unavailable until Persona Agent response is saved."
  };
}
