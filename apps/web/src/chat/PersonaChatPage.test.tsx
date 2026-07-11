// @vitest-environment happy-dom
// Persona Chat render tests for contact-driven conversation layout.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type {
  AgentChatTranscriptImportResult,
  PersonaChatMessage,
  PersonaChatResponseStatus,
  PersonaChatSession,
  ProfilePreviewResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { collapsiblePanelStorageKey, readCollapsiblePanelExpanded, writeCollapsiblePanelExpanded } from "../shell/collapsible-panel-storage";
import {
  chatContactsColumnExpanded,
  PersonaChatContent,
  derivePendingPoll,
  getEligibleImportOwnerRoles,
  resolveImportOwnerRoleSelection
} from "./PersonaChatPage";

// happy-dom v20's file-backed localStorage is inert without a configured path; install a deterministic
// in-memory Storage shim so the collapse-persistence integration exercises real read/write round-trips.
function createStorageMock(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    }
  };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { configurable: true, value: createStorageMock() });
});

afterEach(() => {
  cleanup();
});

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
  expect(html).toContain('data-chat-primary-panel="contacts"');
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

  // Migration lock: both top-level panel titles keep their test ids on the CollapsiblePanel heading, and the
  // disclosure buttons expose aria-expanded — the viewport skeleton anchors depend on these being first-frame visible.
  expect(html).toContain('data-testid="chat-contacts-title"');
  expect(html).toContain('data-testid="chat-memory-context-title"');
  expect(html).toContain('data-page-width-mode="workspace"');
  expect(html).toContain('data-testid="chat-layout-grid"');
  expect(html).toContain('data-chat-primary-panel="conversation"');
  expect(html).toContain('data-testid="chat-composer"');
  expect(html).toContain("aria-expanded");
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
  const personaMessage = chatMessage({ sender: "assistant", text: "Persona reply.", replyStatus: "answered" });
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
  expect(html).toContain("Dialogue Style");
  expect(html).toContain("Decision-Action");
  expect(html).toContain("Relationships");
  expect(html).toContain("Memory owner: User Owner");
  expect(html).toContain("Import chat into memory");
  expect(html).not.toContain("Open session");
  expect(html).not.toContain("Session history");
  expect(html).not.toContain("Product API");
});

test("persona chat stream hides assistant trace rounds and renders tool_result activity chips", () => {
  const userMessage = chatMessage({ sender: "user", text: "Introduce yourself" });
  const thinkingRound = traceToolUse("emit_persona_reply_signals");
  const searchResult = traceToolResult({ id: "trace_search", toolName: "search_relationship_memory", toolKind: "profile_read", summary: { section: "relationship_memory", profileBlockIds: ["profile_block_relationship"], outputLength: 20 } });
  const emptyResult = traceToolResult({ id: "trace_empty", toolName: "search_topic_memory", toolKind: "profile_read", summary: { profileBlockIds: [], emptySection: true } });
  const failedResult = traceToolResult({ id: "trace_failed", toolName: "search_decision_memory", toolKind: "profile_read", status: "failed", summary: { profileBlockIds: [], error: "provider_unreachable" } });
  const rolesResult = traceToolResult({ id: "trace_roles", toolName: "list_workspace_roles", toolKind: "workflow_control", summary: { profileBlockIds: [], outputLength: 3 } });
  const signalsResult = traceToolResult({ id: "trace_signals", toolName: "emit_persona_reply_signals", toolKind: "reply_status", summary: { profileBlockIds: [], outputLength: 12 } });
  const personaMessage = chatMessage({ sender: "assistant", text: "Persona reply.", replyStatus: "answered" });
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail(),
      messages: [userMessage, thinkingRound, searchResult, emptyResult, failedResult, rolesResult, signalsResult, personaMessage],
      responseStatuses: { [userMessage.id]: responseStatus(userMessage.id) },
      session: chatSession(),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: readyTraceState()
    },
    sessionListState: { status: "ready", sessions: [chatSession()] },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Introduce yourself");
  expect(html).toContain("Persona reply.");
  expect(html).toContain("chat-tool-activity");
  // Success search → "Searched \"relationship\" memory" (name from the toolName noun map).
  expect(html).toContain("Searched");
  expect(html).toContain("relationship");
  // Empty section → neutral "No \"topic\" memory yet".
  expect(html).toContain("memory yet");
  expect(html).toContain("topic");
  // Failed lookup → warning "Lookup \"decision\" incomplete".
  expect(html).toContain("incomplete");
  expect(html).toContain("decision");
  // list_workspace_roles queries the role registry, not memory → its own copy, never "Searched … memory".
  expect(html).toContain("Looked up workspace roles");
  // D7: the reply_status terminal tool fires every turn ⇒ no chip in the chat stream.
  expect(html).not.toContain("Prepared the reply");
  // Assistant tool_use thinking round is fully hidden from the chat stream (no tool names/args leak).
  expect(html).not.toContain("emit_persona_reply_signals");
  expect(html).not.toContain("topicHint");
  expect(html).not.toContain("provider_unreachable");
});

test("persona chat content warns when a persona reply is unusually long", () => {
  const userMessage = chatMessage({ sender: "user", text: "Tell me how you see this." });
  const personaMessage = chatMessage({
    sender: "assistant",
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

test("eligible import owners sort the self persona first and default to it", () => {
  const roles: WorkspaceRole[] = [
    ownerRole("role_import_owner", "Imported Owner", "imported"),
    ownerRole("role_self", "My Self", "user_self"),
    ownerRole("role_target", "Alice Target", "imported")
  ];
  const eligible = getEligibleImportOwnerRoles("role_target", roles);

  expect(eligible.map((role) => role.id)).toEqual(["role_self", "role_import_owner"]);
  expect(resolveImportOwnerRoleSelection(eligible, "")).toBe("role_self");
  expect(resolveImportOwnerRoleSelection(eligible, "role_import_owner")).toBe("role_import_owner");
  expect(resolveImportOwnerRoleSelection([], "role_self")).toBe("");
});

test("import panel offers a create-my-person entry when no separate owner exists", () => {
  const html = renderPersonaChatContent({
    conversationState: importReadyConversation(),
    importOwnerRolesState: { status: "ready", roles: [ownerRole("role_target", "Alice Target", "imported")] },
    onCreatePerson: vi.fn(),
    selectedImportOwnerRoleId: "",
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Select a separate user-owned profile before importing this chat.");
  expect(html).toContain("data-testid=\"chat-create-owner-person\"");
  expect(html).toContain("Create my person");
});

test("import panel keeps a secondary create entry when owners exist but no self person is registered", () => {
  const html = renderPersonaChatContent({
    conversationState: importReadyConversation(),
    importOwnerRolesState: { status: "ready", roles: [ownerRole("role_owner", "Other Owner", "imported"), ownerRole("role_second_owner", "Second Owner", "imported")] },
    onCreatePerson: vi.fn(),
    selectedImportOwnerRoleId: "role_owner",
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Import chat into memory");
  expect(html).toContain("data-testid=\"chat-create-owner-person\"");
  expect(html).toContain("New person of mine");
});

test("import panel hides the secondary create entry once a self person is registered", () => {
  const html = renderPersonaChatContent({
    conversationState: importReadyConversation(),
    importOwnerRolesState: { status: "ready", roles: [ownerRole("role_self", "My Self", "user_self"), ownerRole("role_owner", "Other Owner", "imported")] },
    onCreatePerson: vi.fn(),
    selectedImportOwnerRoleId: "role_self",
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Import chat into memory");
  expect(html).not.toContain("data-testid=\"chat-create-owner-person\"");
  expect(html).not.toContain("New person of mine");
});

test("import success renders the session summary the import will remember", () => {
  const html = renderPersonaChatContent({
    conversationState: importReadyConversation(),
    importState: { status: "succeeded", result: { ...chatTranscriptImportResult(), sessionSummary: "The user confirmed the weekend moving plan in this conversation." } },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Summary of what will be remembered");
  expect(html).toContain("The user confirmed the weekend moving plan in this conversation.");
});

test("conversation header renders the new-session button and a self identity badge for self sessions", () => {
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail({ interlocutorMode: "self" }),
      messages: [chatMessage({ sender: "user", text: "Hello" })],
      responseStatuses: {},
      session: chatSession({ interlocutorMode: "self" }),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain('data-testid="chat-new-session"');
  expect(html).toContain("New conversation");
  expect(html).toContain('data-testid="chat-session-identity-badge"');
  expect(html).toContain("Self");
  expect(html).toContain("Import chat into memory");
  expect(html).not.toContain("Roleplay conversations are not written to the memory library.");
});

test("self identity badge shows the resolved counterpart name when the backend bound one", () => {
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail({ interlocutorMode: "self", counterpartRole: { id: "role_self", displayName: "My Self" } }),
      messages: [chatMessage({ sender: "user", text: "Hello" })],
      responseStatuses: {},
      session: chatSession({ interlocutorMode: "self", counterpartRoleId: "role_self" }),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Self");
  expect(html).toContain("My Self");
});

test("roleplay session hides the import entry, shows the disabled notice, and renders the roleplay badge", () => {
  const html = renderPersonaChatContent({
    conversationState: {
      status: "ready",
      detail: sessionDetail({ interlocutorMode: "roleplay", counterpartRole: { id: "role_boss", displayName: "Boss Bob" } }),
      messages: [chatMessage({ sender: "user", text: "Hello" })],
      responseStatuses: {},
      session: chatSession({ interlocutorMode: "roleplay", counterpartRoleId: "role_boss" }),
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Playing: Boss Bob");
  expect(html).toContain('data-testid="chat-roleplay-import-disabled"');
  expect(html).toContain("Roleplay conversations are not written to the memory library.");
  expect(html).not.toContain("Import chat into memory");
});

test("identity dialog renders self and roleplay choices and blocks confirm until a role is picked", () => {
  const html = renderPersonaChatContent({
    disablePortalForServerRender: true,
    conversationState: {
      status: "ready",
      messages: [],
      responseStatuses: {},
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    identity: { dialogOpen: true, mode: "roleplay", counterpartRoleId: "" },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("Start a new conversation");
  expect(html).toContain("Chat as myself");
  expect(html).toContain("Chat while playing a role");
  expect(html).toContain("Role to play");
  expect(html).toContain('data-testid="chat-identity-counterpart-select"');
  const confirmButton = html.match(/<button[^>]*chat-identity-confirm[^>]*>/)?.[0] ?? "";
  expect(confirmButton).toContain("disabled");
});

test("identity dialog enables confirm for the default self identity and shows the user_self hint", () => {
  const html = renderPersonaChatContent({
    disablePortalForServerRender: true,
    conversationState: {
      status: "ready",
      messages: [],
      responseStatuses: {},
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    identity: {
      dialogOpen: true,
      mode: "self",
      rolesState: { status: "ready", roles: [ownerRole("role_self", "My Self", "user_self"), ownerRole("role_target", "Alice Target", "imported")] }
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain("You will chat as “My Self”");
  const confirmButton = html.match(/<button[^>]*chat-identity-confirm[^>]*>/)?.[0] ?? "";
  expect(confirmButton).not.toContain("disabled");
});

test("identity dialog shows an empty-roles notice when no counterpart role exists for roleplay", () => {
  const html = renderPersonaChatContent({
    disablePortalForServerRender: true,
    conversationState: {
      status: "ready",
      messages: [],
      responseStatuses: {},
      targetRole: targetRole({ hasActivePersonaDocument: true }),
      traceState: unavailableTraceState()
    },
    identity: {
      dialogOpen: true,
      mode: "roleplay",
      counterpartRoleId: "",
      rolesState: { status: "ready", roles: [ownerRole("role_target", "Alice Target", "imported")] }
    },
    state: { status: "ready", preview: activePreview() }
  });

  expect(html).toContain('data-testid="chat-identity-no-roles"');
  expect(html).toContain("No other roles are available to play");
  expect(html).not.toContain('data-testid="chat-identity-counterpart-select"');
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

test("contacts column only folds to the rail in the collapsible ready state", () => {
  // Ready panel is the only collapsible one: it may fold when the user collapsed it, else stays expanded.
  expect(chatContactsColumnExpanded(false, "ready")).toBe(false);
  expect(chatContactsColumnExpanded(true, "ready")).toBe(true);
  // Loading / error render a plain glass box / Alert, so they keep full width even when previously collapsed.
  expect(chatContactsColumnExpanded(false, "loading")).toBe(true);
  expect(chatContactsColumnExpanded(false, "error")).toBe(true);
});

test("collapsing the contacts panel flips aria-expanded and persists the collapsed state", async () => {
  render(personaChatContentElement({ state: { status: "ready", preview: activePreview() } }));

  const contactsButton = screen.getByTestId("chat-contacts-title").closest("button");
  expect(contactsButton).not.toBeNull();
  expect(contactsButton?.getAttribute("aria-expanded")).toBe("true");

  fireEvent.click(contactsButton as HTMLButtonElement);

  await waitFor(() => {
    expect(contactsButton?.getAttribute("aria-expanded")).toBe("false");
  });
  expect(readCollapsiblePanelExpanded(collapsiblePanelStorageKey("chat", "workspace_chat_test", "contacts"))).toBe(false);
});

test("a persisted collapsed contacts state folds the panel after mount", async () => {
  writeCollapsiblePanelExpanded(collapsiblePanelStorageKey("chat", "workspace_chat_test", "contacts"), false);

  render(personaChatContentElement({ state: { status: "ready", preview: activePreview() } }));

  await waitFor(() => {
    expect(screen.getByTestId("chat-contacts-title").closest("button")?.getAttribute("aria-expanded")).toBe("false");
  });
});

// Server-renders Persona Chat content to markup for string assertions.
function renderPersonaChatContent(overrides: PersonaChatContentOverrides): string {
  return renderToStaticMarkup(personaChatContentElement(overrides));
}

type PersonaChatContentOverrides = {
  contactSearch?: string;
  conversationState?: Parameters<typeof PersonaChatContent>[0]["conversationState"];
  disablePortalForServerRender?: boolean;
  identity?: Partial<Parameters<typeof PersonaChatContent>[0]["identity"]>;
  importOwnerRolesState?: Parameters<typeof PersonaChatContent>[0]["importOwnerRolesState"];
  importState?: Parameters<typeof PersonaChatContent>[0]["importState"];
  messageText?: string;
  onCreatePerson?: () => void;
  requestState?: Parameters<typeof PersonaChatContent>[0]["requestState"];
  selectedImportOwnerRoleId?: string;
  selectedTargetRoleId?: string;
  selfPersonExists?: boolean;
  sessionListState?: Parameters<typeof PersonaChatContent>[0]["sessionListState"];
  state: Parameters<typeof PersonaChatContent>[0]["state"];
};

// Builds a Persona Chat content element with default no-op callbacks (shared by markup and mount tests).
function personaChatContentElement({
  contactSearch = "",
  conversationState = { status: "idle" },
  disablePortalForServerRender = false,
  identity,
  importOwnerRolesState = { status: "ready", roles: workspaceRoles() },
  importState = { status: "idle" },
  messageText = "",
  onCreatePerson,
  requestState = { status: "idle" },
  selectedImportOwnerRoleId = "role_user_owner",
  selectedTargetRoleId = "role_target",
  selfPersonExists = importOwnerRolesState.status === "ready" && importOwnerRolesState.roles.some((role) => role.identityKind === "user_self"),
  sessionListState = { status: "ready", sessions: [] },
  state
}: PersonaChatContentOverrides): ReactElement {
  return (
    <PersonaChatContent
      contactSearch={contactSearch}
      conversationState={conversationState}
      disablePortalForServerRender={disablePortalForServerRender}
      identity={identityControls(identity)}
      importOwnerRolesState={importOwnerRolesState}
      importState={importState}
      messageText={messageText}
      onCancelImport={vi.fn()}
      onContactSearchChange={vi.fn()}
      onConfirmImport={vi.fn()}
      onCreatePerson={onCreatePerson}
      onImportOwnerRoleIdChange={vi.fn()}
      onMessageTextChange={vi.fn()}
      onOpenImport={vi.fn()}
      onSelectTarget={vi.fn()}
      onSubmit={vi.fn()}
      requestState={requestState}
      selectedImportOwnerRoleId={selectedImportOwnerRoleId}
      selectedTargetRoleId={selectedTargetRoleId}
      selfPersonExists={selfPersonExists}
      sessionListState={sessionListState}
      state={state}
      workspaceId="workspace_chat_test"
    />
  );
}

// Builds identity-selection controls with default no-op callbacks and a closed dialog.
function identityControls(overrides?: Partial<Parameters<typeof PersonaChatContent>[0]["identity"]>): Parameters<typeof PersonaChatContent>[0]["identity"] {
  return {
    counterpartRoleId: "",
    dialogOpen: false,
    mode: "self",
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    onCounterpartChange: vi.fn(),
    onModeChange: vi.fn(),
    onOpenNewSession: vi.fn(),
    requestState: { status: "idle" },
    rolesState: { status: "ready", roles: workspaceRoles() },
    ...overrides
  };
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

// Builds one persisted chat session fixture, optionally carrying E6 session identity fields.
function chatSession(identity?: { counterpartRoleId?: string; interlocutorMode?: PersonaChatSession["interlocutorMode"] }): PersonaChatSession {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    id: "chat_session_1",
    workspaceId: "workspace_chat_test",
    personaAgentId: "persona_agent_1",
    targetRoleId: "role_target",
    defaultCommitId: "commit_active_2",
    status: "active",
    title: "Planning check-in",
    ...(identity?.interlocutorMode === undefined ? {} : { interlocutorMode: identity.interlocutorMode }),
    ...(identity?.counterpartRoleId === undefined ? {} : { counterpartRoleId: identity.counterpartRoleId }),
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

// Builds one target-class memory-owner role fixture with an explicit identity kind.
function ownerRole(id: string, displayName: string, identityKind: WorkspaceRole["identityKind"]): WorkspaceRole {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    id,
    workspaceId: "workspace_chat_test",
    displayName,
    aliases: [],
    profileClass: "target",
    identityKind,
    note: "",
    createdAt: now,
    updatedAt: now
  };
}

// Builds a ready conversation with one user message so the import owner control is available.
function importReadyConversation(): Parameters<typeof PersonaChatContent>[0]["conversationState"] {
  return {
    status: "ready",
    detail: sessionDetail(),
    messages: [chatMessage({ sender: "user", text: "Hello" })],
    responseStatuses: {},
    session: chatSession(),
    targetRole: targetRole({ hasActivePersonaDocument: true }),
    traceState: unavailableTraceState()
  };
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

// Builds one conversation detail fixture, optionally carrying an E6 session identity and counterpart role.
function sessionDetail(identity?: {
  counterpartRole?: { id: string; displayName: string };
  interlocutorMode?: PersonaChatSession["interlocutorMode"];
}): NonNullable<Extract<Parameters<typeof PersonaChatContent>[0]["conversationState"], { status: "ready" }>["detail"]> {
  const now = "2026-07-01T00:00:00.000Z";

  return {
    session: chatSession({
      ...(identity?.interlocutorMode === undefined ? {} : { interlocutorMode: identity.interlocutorMode }),
      ...(identity?.counterpartRole === undefined ? {} : { counterpartRoleId: identity.counterpartRole.id })
    }),
    ...(identity?.counterpartRole === undefined ? {} : { counterpartRole: identity.counterpartRole }),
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
    channel: "chat",
    content: { kind: "text", text },
    ...(replyStatus === undefined ? {} : { replyStatus }),
    createdAt: "2026-07-01T00:00:00.000Z"
  };
}

// Builds one assistant tool_use trace-channel row (a retrieval-loop thinking round).
function traceToolUse(toolName: string): PersonaChatMessage {
  return {
    id: `chat_message_${toolName}_use`,
    sessionId: "chat_session_1",
    sender: "assistant",
    channel: "trace",
    content: { kind: "tool_use", toolCalls: [{ toolCallId: "call_use", toolName, args: { topicHint: "intro" } }] },
    createdAt: "2026-07-01T00:00:00.500Z"
  };
}

// Builds one tool tool_result trace-channel row for the activity-chip split.
function traceToolResult(input: {
  id: string;
  toolName: string;
  toolKind: "profile_read" | "reply_status" | "workflow_control" | "trace";
  status?: "succeeded" | "rejected" | "failed";
  summary: { section?: string; query?: string; profileBlockIds: string[]; outputLength?: number; emptySection?: boolean; error?: string };
}): PersonaChatMessage {
  return {
    id: `chat_message_${input.id}`,
    sessionId: "chat_session_1",
    sender: "tool",
    channel: "trace",
    content: { kind: "tool_result", toolCallId: input.id, toolName: input.toolName, toolKind: input.toolKind, status: input.status ?? "succeeded", summary: input.summary },
    createdAt: "2026-07-01T00:00:00.600Z"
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
      messages: [chatMessage({ sender: "user", text: "Hello" }), chatMessage({ sender: "assistant", text: "Persona reply.", replyStatus: "answered" })],
      toolCalls: [
        {
          id: "tool_identity",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "fetch_persona_identity",
          toolKind: "profile_read",
          inputSummary: { sections: ["role_profile", "dialogue_style"] },
          outputSummary: { profileBlockIds: ["profile_block_role", "profile_block_dialogue"] },
          status: "succeeded",
          createdAt: now
        },
        {
          id: "tool_relationship",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "search_relationship_memory",
          toolKind: "profile_read",
          inputSummary: { query: "How would Alice respond?" },
          outputSummary: { profileBlockIds: ["profile_block_relationship"] },
          status: "succeeded",
          createdAt: now
        },
        {
          id: "tool_decision",
          workspaceId: "workspace_chat_test",
          sessionId: "chat_session_1",
          userMessageId: "chat_message_user",
          toolName: "search_decision_memory",
          toolKind: "profile_read",
          inputSummary: { query: "How would Alice respond?" },
          outputSummary: { profileBlockIds: ["profile_block_decision"] },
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
          usedProfileBlockIds: ["profile_block_role", "profile_block_dialogue", "profile_block_relationship", "profile_block_decision"],
          toolCallTraceIds: ["tool_identity", "tool_relationship", "tool_decision"],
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
