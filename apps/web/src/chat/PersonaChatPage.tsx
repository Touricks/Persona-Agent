// Client-rendered Persona Chat entry page backed by active profile version availability.

"use client";

import AddCommentOutlinedIcon from "@mui/icons-material/AddCommentOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LibraryAddOutlinedIcon from "@mui/icons-material/LibraryAddOutlined";
import SearchIcon from "@mui/icons-material/Search";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  InputAdornment,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  type SelectChangeEvent,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { personaChatMessageText } from "@persona-memory/contracts";
import type {
  AgentChatTranscriptImportResult,
  PersonaChatMessage,
  PersonaChatMessageContent,
  PersonaChatResponseStatus,
  PersonaChatSession,
  PersonaChatSessionDetailResponse,
  ProfilePreviewResponse,
  ProfilePreviewTargetRole,
  WorkspaceRole
} from "@persona-memory/contracts";
import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { CollapsiblePanel } from "../shell/CollapsiblePanel";
import { collapsiblePanelStorageKey, readCollapsiblePanelExpanded, writeCollapsiblePanelExpanded } from "../shell/collapsible-panel-storage";
import { PageScrollShell } from "../shell/PageScrollShell";
import { CreatePersonDialog } from "../roles/CreatePersonDialog";
import { loadProfilePreview, type ProfilePreviewApiErrorState, type ProfilePreviewViewState } from "../profile/profile-preview-client";
import { getTraceConsoleChatSessionDetail, type TraceConsoleChatDetailState } from "../trace/trace-console-client";
import {
  decideChatResponsePollAction,
  getPersonaChatResponseStatus,
  getPersonaChatSessionDetail,
  importPersonaChatTranscript,
  listPersonaChatMessages,
  listPersonaChatSessions,
  listWorkspaceRolesForChat,
  sendPersonaChatMessage,
  shouldPollPersonaChatResponse,
  startPersonaChatSession,
  type ListPersonaChatSessionsResult,
  type PersonaChatApiErrorState,
  type SendPersonaChatMessageResult
} from "./persona-chat-client";

interface PersonaChatPageProps {
  initialSessionId?: string;
  workspaceId: string;
}

interface PersonaChatContentProps {
  contactSearch: string;
  conversationState: PersonaChatConversationViewState;
  disablePortalForServerRender?: boolean;
  identity: PersonaChatIdentityControls;
  importOwnerRolesState: PersonaChatImportOwnerRolesViewState;
  importState: PersonaChatImportRequestState;
  messageText: string;
  onCancelImport(): void;
  onContactSearchChange(value: string): void;
  onConfirmImport(): void;
  onCreatePerson?: (() => void) | undefined;
  onImportOwnerRoleIdChange(roleId: string): void;
  onMessageTextChange(messageText: string): void;
  onOpenImport(): void;
  onSelectTarget(targetRoleId: string): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  requestState: PersonaChatConversationRequestState;
  selectedImportOwnerRoleId: string;
  selectedTargetRoleId: string;
  selfPersonExists?: boolean;
  sessionListState: PersonaChatSessionListViewState;
  state: ProfilePreviewViewState;
  workspaceId: string;
}

type PersonaChatConversationRequestState = { status: "idle" } | { status: "submitting" } | PersonaChatApiErrorState;
type PersonaChatImportRequestState =
  | { status: "idle" }
  | { status: "confirming" }
  | { status: "submitting" }
  | { status: "succeeded"; result: AgentChatTranscriptImportResult }
  | PersonaChatApiErrorState;

type PersonaChatImportOwnerRolesViewState = { status: "loading" } | { status: "ready"; roles: WorkspaceRole[] } | PersonaChatApiErrorState;

type PersonaChatSessionListViewState =
  | { status: "loading" }
  | { status: "ready"; sessions: PersonaChatSession[] }
  | PersonaChatApiErrorState;

type PersonaChatConversationViewState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      detail?: PersonaChatSessionDetailResponse;
      messages: PersonaChatMessage[];
      responseStatuses: Record<string, PersonaChatResponseStatus>;
      session?: PersonaChatSession;
      targetRole: ProfilePreviewTargetRole;
      traceState: TraceConsoleChatDetailState;
    }
  | PersonaChatApiErrorState;

type MemorySectionKey = "role_profile" | "dialogue_style" | "decision_action" | "relationship_memory" | "topic_memory";

type InterlocutorMode = "self" | "roleplay";

// E6-5 identity-selection controls for the new-session dialog. Everything here is chosen through radio
// and select inputs (zero free text) and the counterpart role list is the raw workspace role registry
// (never filtered by profileClass — the played role can be any existing role except the current target).
interface PersonaChatIdentityControls {
  counterpartRoleId: string;
  dialogOpen: boolean;
  mode: InterlocutorMode;
  onClose(): void;
  onConfirm(): void;
  onCounterpartChange(roleId: string): void;
  onModeChange(mode: InterlocutorMode): void;
  onOpenNewSession(): void;
  requestState: PersonaChatConversationRequestState;
  rolesState: PersonaChatImportOwnerRolesViewState;
}

const chatImportPolicyVersion = "persona-memory-v10-p0";
const chatImportPromptVersion = "prompt.agent-chat-import.v1";
const personaChatResponsePollIntervalMs = 2000;

interface PendingResponsePoll {
  sessionId: string;
  userMessageId: string;
}

const unavailableTraceState = (workspaceId: string): TraceConsoleChatDetailState => ({
  status: "unavailable",
  workspaceId,
  message: "No saved reply trace yet."
});

// Renders the stateful Persona Chat entry page inside the workspace shell.
export function PersonaChatPage({ initialSessionId, workspaceId }: PersonaChatPageProps): ReactNode {
  const { t } = useTranslation("chat");
  const [viewState, setViewState] = useState<ProfilePreviewViewState>({ status: "loading" });
  const [sessionListState, setSessionListState] = useState<PersonaChatSessionListViewState>({ status: "loading" });
  const [conversationState, setConversationState] = useState<PersonaChatConversationViewState>({ status: "idle" });
  const [requestState, setRequestState] = useState<PersonaChatConversationRequestState>({ status: "idle" });
  const [importOwnerRolesState, setImportOwnerRolesState] = useState<PersonaChatImportOwnerRolesViewState>({ status: "loading" });
  const [importState, setImportState] = useState<PersonaChatImportRequestState>({ status: "idle" });
  const [identityRolesState, setIdentityRolesState] = useState<PersonaChatImportOwnerRolesViewState>({ status: "loading" });
  const [selectedTargetRoleId, setSelectedTargetRoleId] = useState("");
  const [selectedImportOwnerRoleId, setSelectedImportOwnerRoleId] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [messageText, setMessageText] = useState("");
  const [pendingPoll, setPendingPoll] = useState<PendingResponsePoll | undefined>(undefined);
  const [preferredSessionId, setPreferredSessionId] = useState<string | undefined>(undefined);
  const [isCreatePersonOpen, setIsCreatePersonOpen] = useState(false);
  const [isIdentityDialogOpen, setIsIdentityDialogOpen] = useState(false);
  const [identityMode, setIdentityMode] = useState<InterlocutorMode>("self");
  const [identityCounterpartRoleId, setIdentityCounterpartRoleId] = useState("");
  const [identityRequestState, setIdentityRequestState] = useState<PersonaChatConversationRequestState>({ status: "idle" });

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    setSessionListState({ status: "loading" });
    setImportOwnerRolesState({ status: "loading" });
    setIdentityRolesState({ status: "loading" });
    setConversationState({ status: "idle" });
    setImportState({ status: "idle" });
    setSelectedImportOwnerRoleId("");
    setPreferredSessionId(undefined);
    void loadProfilePreview(workspaceId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });
    void loadPersonaChatSessionList(workspaceId).then((nextState) => {
      if (!cancelled) {
        setSessionListState(nextState);
      }
    });
    void loadImportOwnerRoles(workspaceId).then((nextState) => {
      if (!cancelled) {
        setImportOwnerRolesState(nextState);
      }
    });
    void loadIdentityRoles(workspaceId).then((nextState) => {
      if (!cancelled) {
        setIdentityRolesState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (viewState.status !== "ready") {
      return;
    }
    if (initialSessionId !== undefined && selectedTargetRoleId.length === 0 && sessionListState.status === "loading") {
      return;
    }
    const initialTarget =
      initialSessionId === undefined || selectedTargetRoleId.length > 0 || sessionListState.status !== "ready"
        ? undefined
        : resolveInitialSessionTarget(viewState.preview.targetRoles, sessionListState.sessions, initialSessionId);
    const nextTarget = resolveSelectedTarget(viewState.preview.targetRoles, selectedTargetRoleId);
    const targetToSelect = initialTarget ?? nextTarget;
    if (targetToSelect !== undefined && targetToSelect.id !== selectedTargetRoleId) {
      setSelectedTargetRoleId(targetToSelect.id);
    }
  }, [initialSessionId, selectedTargetRoleId, sessionListState, viewState]);

  useEffect(() => {
    if (viewState.status !== "ready" || sessionListState.status !== "ready") {
      return;
    }
    const selectedTarget = resolveSelectedTarget(viewState.preview.targetRoles, selectedTargetRoleId);
    if (selectedTarget === undefined) {
      setConversationState({ status: "idle" });
      return;
    }

    let cancelled = false;
    setConversationState({ status: "loading" });
    void loadConversationForTarget(workspaceId, selectedTarget, sessionListState.sessions, preferredSessionId ?? initialSessionId).then((nextState) => {
      if (!cancelled) {
        setConversationState(nextState);
        setPendingPoll(derivePendingPoll(nextState));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [initialSessionId, preferredSessionId, selectedTargetRoleId, sessionListState, viewState, workspaceId]);

  // Polls the durable response status for an in-flight persona reply, mirroring Profile Build polling.
  useEffect(() => {
    if (pendingPoll === undefined) {
      return;
    }

    const { sessionId, userMessageId } = pendingPoll;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function pollResponseStatus(): Promise<void> {
      const result = await getPersonaChatResponseStatus(workspaceId, sessionId, userMessageId);
      if (cancelled) {
        return;
      }

      const decision = decideChatResponsePollAction(result);
      if (decision.action === "reschedule") {
        timer = setTimeout(() => {
          void pollResponseStatus();
        }, personaChatResponsePollIntervalMs);
        return;
      }
      if (decision.action === "apply_failed") {
        setConversationState((current) =>
          current.status === "ready"
            ? { ...current, responseStatuses: { ...current.responseStatuses, [userMessageId]: decision.responseStatus } }
            : current
        );
        setPendingPoll(undefined);
        return;
      }
      if (decision.action === "reload_conversation") {
        const refreshed = await loadConversationBySession(workspaceId, sessionId);
        if (cancelled) {
          return;
        }
        setConversationState(refreshed);
      }
      setPendingPoll(undefined);
    }

    void pollResponseStatus();

    return () => {
      cancelled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [pendingPoll, workspaceId]);

  useEffect(() => {
    if (importOwnerRolesState.status !== "ready") {
      return;
    }
    const selectedTarget = viewState.status === "ready" ? resolveSelectedTarget(viewState.preview.targetRoles, selectedTargetRoleId) : undefined;
    const targetRoleId = conversationState.status === "ready" ? conversationState.targetRole.id : selectedTarget?.id;
    const eligibleOwnerRoles = getEligibleImportOwnerRoles(targetRoleId, importOwnerRolesState.roles);
    const nextSelection = resolveImportOwnerRoleSelection(eligibleOwnerRoles, selectedImportOwnerRoleId);
    if (nextSelection !== selectedImportOwnerRoleId) {
      setSelectedImportOwnerRoleId(nextSelection);
    }
  }, [conversationState, importOwnerRolesState, selectedImportOwnerRoleId, selectedTargetRoleId, viewState]);

  // Opens the identity-selection dialog for an explicit new conversation, resetting the draft to self.
  function handleOpenNewSession(): void {
    setIdentityMode("self");
    setIdentityCounterpartRoleId("");
    setIdentityRequestState({ status: "idle" });
    setIsIdentityDialogOpen(true);
  }

  // Closes the identity-selection dialog without starting a conversation.
  function handleCloseNewSession(): void {
    if (identityRequestState.status === "submitting") {
      return;
    }

    setIsIdentityDialogOpen(false);
  }

  // Starts a durable conversation with the chosen session identity, then switches the thread to it.
  async function handleConfirmNewSession(): Promise<void> {
    const selectedTarget = viewState.status === "ready" ? resolveSelectedTarget(viewState.preview.targetRoles, selectedTargetRoleId) : undefined;
    if (selectedTarget === undefined || !isTargetChatReady(selectedTarget) || identityRequestState.status === "submitting") {
      return;
    }
    if (identityMode === "roleplay" && identityCounterpartRoleId.length === 0) {
      return;
    }

    setIdentityRequestState({ status: "submitting" });
    const startResult = await startPersonaChatSession(workspaceId, {
      targetRoleId: selectedTarget.id,
      ...(selectedTarget.activeCommitId === undefined ? {} : { defaultCommitId: selectedTarget.activeCommitId }),
      interlocutorMode: identityMode,
      ...(identityMode === "roleplay" ? { counterpartRoleId: identityCounterpartRoleId } : {})
    });
    if (isPersonaChatApiErrorState(startResult)) {
      setIdentityRequestState(startResult);
      return;
    }

    setIdentityRequestState({ status: "idle" });
    setIsIdentityDialogOpen(false);
    setPreferredSessionId(startResult.session.id);
    const refreshedList = await loadPersonaChatSessionList(workspaceId);
    setSessionListState(refreshedList);
  }

  // Opens the shared create-person dialog so the user can define their own memory-owner persona.
  function handleOpenCreatePerson(): void {
    setIsCreatePersonOpen(true);
  }

  // Closes the create-person dialog without touching import owner state.
  function handleCloseCreatePerson(): void {
    setIsCreatePersonOpen(false);
  }

  // Reloads memory-owner candidates after a new person is created and selects the freshly created role.
  async function handleOwnerPersonCreated(role: WorkspaceRole): Promise<void> {
    setIsCreatePersonOpen(false);
    const nextState = await loadImportOwnerRoles(workspaceId);
    setImportOwnerRolesState(nextState);
    setSelectedImportOwnerRoleId(role.id);
  }

  // Sends a user-authored message, creating the durable conversation only when needed.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const selectedTarget = viewState.status === "ready" ? resolveSelectedTarget(viewState.preview.targetRoles, selectedTargetRoleId) : undefined;
    const trimmedMessageText = messageText.trim();
    if (selectedTarget === undefined || trimmedMessageText.length === 0 || requestState.status === "submitting") {
      return;
    }
    if (!isTargetChatReady(selectedTarget)) {
      setRequestState({
        status: "error",
        errorCode: "PERSONA_CHAT_TARGET_NOT_READY",
        message: t("conversation.targetNotReady")
      });
      return;
    }

    setRequestState({ status: "submitting" });
    let sessionId = conversationState.status === "ready" ? conversationState.session?.id : undefined;
    if (sessionId === undefined) {
      const startResult = await startPersonaChatSession(workspaceId, {
        targetRoleId: selectedTarget.id,
        ...(selectedTarget.activeCommitId === undefined ? {} : { defaultCommitId: selectedTarget.activeCommitId })
      });
      if (isPersonaChatApiErrorState(startResult)) {
        setRequestState(startResult);
        return;
      }
      sessionId = startResult.session.id;
    }

    const sendResult: SendPersonaChatMessageResult = await sendPersonaChatMessage(workspaceId, sessionId, { messageText: trimmedMessageText });
    if (isPersonaChatApiErrorState(sendResult)) {
      setRequestState(sendResult);
      return;
    }

    setMessageText("");
    setRequestState({ status: "idle" });
    setPreferredSessionId(sessionId);
    const refreshedConversation = await loadConversationBySession(workspaceId, sessionId);
    setConversationState(refreshedConversation);
    setPendingPoll(derivePendingPoll(refreshedConversation));
    const refreshedList = await loadPersonaChatSessionList(workspaceId);
    setSessionListState(refreshedList);
  }

  // Opens the explicit memory-import confirmation for a non-empty selected conversation.
  function handleOpenImport(): void {
    if (conversationState.status !== "ready" || conversationState.session === undefined || conversationState.messages.length === 0 || importState.status === "submitting") {
      return;
    }

    setImportState({ status: "confirming" });
  }

  // Closes the memory-import confirmation without writing product state.
  function handleCancelImport(): void {
    if (importState.status === "confirming") {
      setImportState({ status: "idle" });
    }
  }

  // Confirms explicit chat import through the existing source/Profile Build workflow.
  async function handleConfirmImport(): Promise<void> {
    if (conversationState.status !== "ready" || conversationState.session === undefined || selectedImportOwnerRoleId.length === 0 || importState.status === "submitting") {
      return;
    }

    setImportState({ status: "submitting" });
    const result = await importPersonaChatTranscript(workspaceId, {
      sessionId: conversationState.session.id,
      allowedUpdateOwnerRoleId: selectedImportOwnerRoleId,
      policyVersion: chatImportPolicyVersion,
      promptVersion: chatImportPromptVersion
    });
    if (isPersonaChatApiErrorState(result)) {
      setImportState(result);
      return;
    }

    setImportState({ status: "succeeded", result });
  }

  // A workspace holds at most one "me" person; when one exists the create-self flows are guarded off.
  const selfPersonExists =
    importOwnerRolesState.status === "ready" && importOwnerRolesState.roles.some((role) => role.identityKind === "user_self");

  return (
    <AppShell activeRoute="chat" workspaceId={workspaceId}>
      <PersonaChatContent
        contactSearch={contactSearch}
        conversationState={conversationState}
        identity={{
          counterpartRoleId: identityCounterpartRoleId,
          dialogOpen: isIdentityDialogOpen,
          mode: identityMode,
          onClose: handleCloseNewSession,
          onConfirm: () => {
            void handleConfirmNewSession();
          },
          onCounterpartChange: setIdentityCounterpartRoleId,
          onModeChange: setIdentityMode,
          onOpenNewSession: handleOpenNewSession,
          requestState: identityRequestState,
          rolesState: identityRolesState
        }}
        importOwnerRolesState={importOwnerRolesState}
        importState={importState}
        messageText={messageText}
        onCancelImport={handleCancelImport}
        onContactSearchChange={setContactSearch}
        onConfirmImport={() => {
          void handleConfirmImport();
        }}
        onCreatePerson={handleOpenCreatePerson}
        onImportOwnerRoleIdChange={setSelectedImportOwnerRoleId}
        onMessageTextChange={setMessageText}
        onOpenImport={handleOpenImport}
        onSelectTarget={setSelectedTargetRoleId}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        requestState={requestState}
        selectedImportOwnerRoleId={selectedImportOwnerRoleId}
        selectedTargetRoleId={selectedTargetRoleId}
        selfPersonExists={selfPersonExists}
        sessionListState={sessionListState}
        state={viewState}
        workspaceId={workspaceId}
      />
      <CreatePersonDialog
        defaultIsSelf
        onClose={handleCloseCreatePerson}
        onCreated={(role) => {
          void handleOwnerPersonCreated(role);
        }}
        open={isCreatePersonOpen}
        selfPersonExists={selfPersonExists}
        workspaceId={workspaceId}
      />
    </AppShell>
  );
}

// Loads persisted chat sessions for the contact conversation resolver.
async function loadPersonaChatSessionList(workspaceId: string): Promise<PersonaChatSessionListViewState> {
  const result: ListPersonaChatSessionsResult = await listPersonaChatSessions(workspaceId);
  if (isPersonaChatApiErrorState(result)) {
    return result;
  }

  return { status: "ready", sessions: result.sessions };
}

// Loads target roles that can own an explicit chat import.
async function loadImportOwnerRoles(workspaceId: string): Promise<PersonaChatImportOwnerRolesViewState> {
  const result = await listWorkspaceRolesForChat(workspaceId);
  if (isPersonaChatApiErrorState(result)) {
    return result;
  }

  return { status: "ready", roles: result.roles.filter((role) => role.profileClass === "target") };
}

// Loads the full workspace role registry for the roleplay counterpart picker (unfiltered by profileClass:
// the played role can be any existing role; the current session target is excluded at render time).
async function loadIdentityRoles(workspaceId: string): Promise<PersonaChatImportOwnerRolesViewState> {
  const result = await listWorkspaceRolesForChat(workspaceId);
  if (isPersonaChatApiErrorState(result)) {
    return result;
  }

  return { status: "ready", roles: result.roles };
}

// Loads the latest persisted conversation for one selected target role.
async function loadConversationForTarget(
  workspaceId: string,
  targetRole: ProfilePreviewTargetRole,
  sessions: readonly PersonaChatSession[],
  preferredSessionId?: string
): Promise<PersonaChatConversationViewState> {
  const candidateSessions = sessions
    .filter((session) => session.targetRoleId === targetRole.id && session.status !== "deleted")
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  if (candidateSessions.length === 0) {
    return {
      status: "ready",
      messages: [],
      responseStatuses: {},
      targetRole,
      traceState: unavailableTraceState(workspaceId)
    };
  }

  const preferredSession = preferredSessionId === undefined ? undefined : candidateSessions.find((session) => session.id === preferredSessionId);
  const orderedCandidateSessions =
    preferredSession === undefined ? candidateSessions : [preferredSession, ...candidateSessions.filter((session) => session.id !== preferredSession.id)];
  let newestReadyConversation: Extract<PersonaChatConversationViewState, { status: "ready" }> | undefined;
  let firstError: PersonaChatApiErrorState | undefined;
  for (const session of orderedCandidateSessions) {
    const conversation = await loadConversationBySession(workspaceId, session.id);
    if (conversation.status === "ready") {
      if (session.id === preferredSession?.id) {
        return conversation;
      }
      newestReadyConversation ??= conversation;
      if (conversation.messages.length > 0) {
        return conversation;
      }
      continue;
    }
    if (isPersonaChatApiErrorState(conversation)) {
      firstError ??= conversation;
    }
  }

  return newestReadyConversation ?? firstError ?? { status: "error", errorCode: "CHAT_CONVERSATION_UNAVAILABLE", message: "Conversation history is unavailable." };
}

// Loads one persisted conversation thread plus response and trace read models.
async function loadConversationBySession(workspaceId: string, sessionId: string): Promise<PersonaChatConversationViewState> {
  const detail = await getPersonaChatSessionDetail(workspaceId, sessionId);
  if (isPersonaChatApiErrorState(detail)) {
    return detail;
  }
  const messages = await listPersonaChatMessages(workspaceId, sessionId);
  if (isPersonaChatApiErrorState(messages)) {
    return messages;
  }
  const responseStatuses = await loadResponseStatuses(workspaceId, sessionId, messages.messages);
  const traceState = await getTraceConsoleChatSessionDetail(workspaceId, sessionId);

  return {
    status: "ready",
    detail,
    messages: messages.messages,
    responseStatuses,
    session: detail.session,
    targetRole: detail.targetRole,
    traceState
  };
}

// Finds the newest user message still awaiting a persona reply so polling survives reloads and deep links.
export function derivePendingPoll(state: PersonaChatConversationViewState): PendingResponsePoll | undefined {
  if (state.status !== "ready" || state.session === undefined) {
    return undefined;
  }

  for (let index = state.messages.length - 1; index >= 0; index -= 1) {
    const message = state.messages[index];
    if (message === undefined || message.sender !== "user") {
      continue;
    }
    const responseStatus = state.responseStatuses[message.id];
    if (responseStatus !== undefined && shouldPollPersonaChatResponse(responseStatus.status)) {
      return { sessionId: state.session.id, userMessageId: message.id };
    }
  }

  return undefined;
}

// Loads backend-owned response status for each persisted user message.
async function loadResponseStatuses(
  workspaceId: string,
  sessionId: string,
  messages: readonly PersonaChatMessage[]
): Promise<Record<string, PersonaChatResponseStatus>> {
  const statuses: Record<string, PersonaChatResponseStatus> = {};
  for (const message of messages) {
    if (message.sender !== "user") {
      continue;
    }
    const result = await getPersonaChatResponseStatus(workspaceId, sessionId, message.id);
    if (!isPersonaChatApiErrorState(result)) {
      statuses[message.id] = result;
    }
  }

  return statuses;
}

// Desktop column tracks: expanded panels keep their design widths; a collapsed panel folds to a full-height rail.
const CHAT_CONTACTS_COL = "270px";
const CHAT_MEMORY_COL = "320px";
const CHAT_COLLAPSED_COL = "52px";
// 270px contacts + 320px memory + two 16px gaps + 480px minimum conversation. The layout uses the
// PageScrollShell container rather than a browser breakpoint, so AppShell navigation/padding is already excluded.
const CHAT_THREE_COLUMN_MIN_WIDTH = 1102;
const CHAT_THREE_COLUMN_QUERY = `@container (min-width: ${CHAT_THREE_COLUMN_MIN_WIDTH}px)`;

// Contacts column only folds to the rail when the collapsible ready panel is shown; loading/error render a plain
// glass box / Alert (no CollapsiblePanel), so they must keep full width or the box gets squeezed into the rail.
export function chatContactsColumnExpanded(contactsExpanded: boolean, contactsStatus: ProfilePreviewViewState["status"]): boolean {
  return contactsExpanded || contactsStatus !== "ready";
}

// Renders Persona Chat contact selection, thread, and memory context panels.
export function PersonaChatContent({
  contactSearch,
  conversationState,
  disablePortalForServerRender = false,
  identity,
  importOwnerRolesState,
  importState,
  messageText,
  onCancelImport,
  onContactSearchChange,
  onConfirmImport,
  onCreatePerson,
  onImportOwnerRoleIdChange,
  onMessageTextChange,
  onOpenImport,
  onSelectTarget,
  onSubmit,
  requestState,
  selectedImportOwnerRoleId,
  selectedTargetRoleId,
  selfPersonExists = false,
  sessionListState,
  state,
  workspaceId
}: PersonaChatContentProps): ReactNode {
  const { t } = useTranslation("chat");
  const selectedTarget = state.status === "ready" ? resolveSelectedTarget(state.preview.targetRoles, selectedTargetRoleId) : undefined;
  const prioritizeConversation = selectedTarget !== undefined && isTargetChatReady(selectedTarget);

  // Top-level contacts/memory panels collapse independently; state lives here because the grid recomputes its
  // lg column tracks from collapse state. First frame defaults to expanded (SSR-safe); useEffect reads persisted
  // state after hydration so a prior collapse survives refresh/session switches without a hydration mismatch.
  const contactsCollapseKey = collapsiblePanelStorageKey("chat", workspaceId, "contacts");
  const memoryCollapseKey = collapsiblePanelStorageKey("chat", workspaceId, "memory");
  const [contactsExpanded, setContactsExpanded] = useState(true);
  const [memoryExpanded, setMemoryExpanded] = useState(true);

  useEffect(() => {
    const storedContacts = readCollapsiblePanelExpanded(contactsCollapseKey);
    if (storedContacts !== undefined) {
      setContactsExpanded(storedContacts);
    }
    const storedMemory = readCollapsiblePanelExpanded(memoryCollapseKey);
    if (storedMemory !== undefined) {
      setMemoryExpanded(storedMemory);
    }
  }, [contactsCollapseKey, memoryCollapseKey]);

  const toggleContacts = (): void => {
    setContactsExpanded((previous) => {
      const next = !previous;
      writeCollapsiblePanelExpanded(contactsCollapseKey, next);
      return next;
    });
  };
  const toggleMemory = (): void => {
    setMemoryExpanded((previous) => {
      const next = !previous;
      writeCollapsiblePanelExpanded(memoryCollapseKey, next);
      return next;
    });
  };

  return (
    <PageScrollShell
      header={
        <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
          {t("common:nav.chat")}
        </Typography>
      }
      screenLabel="Chat"
      widthMode="workspace"
    >
      <Box
        data-chat-primary-panel={prioritizeConversation ? "conversation" : "contacts"}
        data-testid="chat-layout-grid"
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateAreas: prioritizeConversation ? '"conversation" "contacts" "memory"' : '"contacts" "conversation" "memory"',
          gridTemplateColumns: "1fr",
          [CHAT_THREE_COLUMN_QUERY]: {
            gridTemplateAreas: '"contacts conversation memory"',
            gridTemplateColumns: `${chatContactsColumnExpanded(contactsExpanded, state.status) ? CHAT_CONTACTS_COL : CHAT_COLLAPSED_COL} minmax(480px, 1fr) ${memoryExpanded ? CHAT_MEMORY_COL : CHAT_COLLAPSED_COL}`,
            height: 640,
            maxHeight: "70vh"
          },
          minHeight: 0,
          mt: 3
        }}
      >
        <Box sx={{ gridArea: "contacts", minHeight: 0, minWidth: 0, [CHAT_THREE_COLUMN_QUERY]: { height: "100%" } }}>
          {renderContactsPanel({
            contactSearch,
            expanded: contactsExpanded,
            onContactSearchChange,
            onSelectTarget,
            onToggle: toggleContacts,
            selectedTargetRoleId,
            state,
            t,
            workspaceId
          })}
        </Box>
        <Box sx={{ gridArea: "conversation", minHeight: 0, minWidth: 0, [CHAT_THREE_COLUMN_QUERY]: { height: "100%" } }}>
          {renderConversationPanel({
            conversationState,
            messageText,
            onMessageTextChange,
            onOpenNewSession: identity.onOpenNewSession,
            onSubmit,
            prioritizeInSingleColumn: prioritizeConversation,
            requestState,
            selectedTarget,
            t,
            workspaceId
          })}
        </Box>
        <Box sx={{ gridArea: "memory", minHeight: 0, minWidth: 0, [CHAT_THREE_COLUMN_QUERY]: { height: "100%" } }}>
          {renderMemoryContextPanel({
            conversationState,
            expanded: memoryExpanded,
            importOwnerRolesState,
            importState,
            onCreatePerson,
            onImportOwnerRoleIdChange,
            onOpenImport,
            onToggle: toggleMemory,
            selectedImportOwnerRoleId,
            selectedTarget,
            selfPersonExists,
            sessionListState,
            t,
            workspaceId
          })}
        </Box>
      </Box>
      {renderImportDialog({
        conversationState,
        disablePortalForServerRender,
        importOwnerRolesState,
        importState,
        onCancelImport,
        onConfirmImport,
        selectedImportOwnerRoleId,
        selectedTarget,
        t
      })}
      {renderIdentityDialog({ disablePortalForServerRender, identity, selectedTarget, t })}
    </PageScrollShell>
  );
}

// Renders profile preview loading, error, empty, or searchable target list states.
function renderContactsPanel({
  contactSearch,
  expanded,
  onContactSearchChange,
  onSelectTarget,
  onToggle,
  selectedTargetRoleId,
  state,
  t,
  workspaceId
}: {
  contactSearch: string;
  expanded: boolean;
  onContactSearchChange(value: string): void;
  onSelectTarget(targetRoleId: string): void;
  onToggle(): void;
  selectedTargetRoleId: string;
  state: ProfilePreviewViewState;
  t: TFunction<"chat">;
  workspaceId: string;
}): ReactNode {
  if (state.status === "loading") {
    return (
      <Box sx={glassPanelSx}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography sx={{ color: "text.secondary" }}>{t("contacts.loading")}</Typography>
        </Stack>
      </Box>
    );
  }
  if (state.status === "error") {
    return renderProfileErrorState(state, t);
  }

  return renderReadyContactsPanel({
    contactSearch,
    expanded,
    onContactSearchChange,
    onSelectTarget,
    onToggle,
    preview: state.preview,
    selectedTargetRoleId,
    t,
    workspaceId
  });
}

// Renders the ready contact list with search and clickable cards.
function renderReadyContactsPanel({
  contactSearch,
  expanded,
  onContactSearchChange,
  onSelectTarget,
  onToggle,
  preview,
  selectedTargetRoleId,
  t,
  workspaceId
}: {
  contactSearch: string;
  expanded: boolean;
  onContactSearchChange(value: string): void;
  onSelectTarget(targetRoleId: string): void;
  onToggle(): void;
  preview: ProfilePreviewResponse;
  selectedTargetRoleId: string;
  t: TFunction<"chat">;
  workspaceId: string;
}): ReactNode {
  if (preview.targetRoles.length === 0) {
    return (
      <Box sx={{ ...glassPanelSx, textAlign: "center" }}>
        <Stack spacing={2} sx={{ alignItems: "center" }}>
          <Typography sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.15rem", fontWeight: 900 }}>
            {t("contacts.emptyTitle")}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.7 }}>{t("contacts.emptyHint")}</Typography>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "center" }}>
            <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/roles`} variant="outlined">
              {t("contacts.openRoles")}
            </Button>
            <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`} variant="contained">
              {t("contacts.openProfileBuild")}
            </Button>
          </Box>
        </Stack>
      </Box>
    );
  }

  const normalizedSearch = contactSearch.trim().toLowerCase();
  const filteredTargets =
    normalizedSearch.length === 0
      ? preview.targetRoles
      : preview.targetRoles.filter((targetRole) => targetRole.displayName.toLowerCase().includes(normalizedSearch));

  return (
    <CollapsiblePanel
      bodySx={{ display: "flex", flexDirection: "column", height: { lg: "100%" }, minHeight: 0 }}
      contentId="chat-contacts-content"
      expanded={expanded}
      fillHeight
      onToggle={onToggle}
      shellSx={{ borderColor: "rgba(34, 197, 94, 0.28)" }}
      title={t("contacts.title")}
      titleSx={panelEyebrowSx}
      titleTestId="chat-contacts-title"
    >
      <Stack spacing={1.5} sx={{ flex: 1, minHeight: 0 }}>
        <TextField
          fullWidth
          label={t("contacts.searchLabel")}
          onChange={(event) => onContactSearchChange(event.target.value)}
          placeholder={t("contacts.searchPlaceholder")}
          size="small"
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              )
            }
          }}
          value={contactSearch}
        />
        {filteredTargets.length === 0 ? (
          <Box sx={noticePanelSx}>{t("contacts.noMatches")}</Box>
        ) : (
          <Box data-testid="chat-contact-scroll" sx={{ flex: 1, minHeight: 0, overflowY: "auto", pr: 0.5 }}>
            <Stack spacing={1}>
              {filteredTargets.map((targetRole) => (
                renderTargetRoleTile(targetRole, selectedTargetRoleId === targetRole.id, onSelectTarget, t)
              ))}
            </Stack>
          </Box>
        )}
      </Stack>
    </CollapsiblePanel>
  );
}

// Renders one clickable target role card without a separate start button.
function renderTargetRoleTile(
  targetRole: ProfilePreviewTargetRole,
  selected: boolean,
  onSelectTarget: (targetRoleId: string) => void,
  t: TFunction<"chat">
): ReactNode {
  const isAvailable = isTargetChatReady(targetRole);
  const initials = initialsFromName(targetRole.displayName);

  return (
    <Box
      aria-pressed={selected}
      key={targetRole.id}
      onClick={() => onSelectTarget(targetRole.id)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") {
          return;
        }

        event.preventDefault();
        onSelectTarget(targetRole.id);
      }}
      role="button"
      sx={{
        ...nestedPanelSx,
        borderColor: selected ? "rgba(74, 222, 128, 0.42)" : "rgba(255, 255, 255, 0.08)",
        boxShadow: selected ? "0 0 26px rgba(34, 197, 94, 0.14)" : "none",
        cursor: "pointer",
        outline: "none",
        transition: "border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease",
        "&:focus-visible": {
          outline: "2px solid rgba(34, 211, 238, 0.78)",
          outlineOffset: 3
        },
        "&:hover": {
          borderColor: "rgba(74, 222, 128, 0.32)",
          transform: "translateY(-1px)"
        }
      }}
      tabIndex={0}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
        <Box sx={targetAvatarSx(isAvailable)}>{initials}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            component="h3"
            sx={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
          >
            {targetRole.displayName}
          </Typography>
          <Chip label={isAvailable ? t("contacts.ready") : t("contacts.noProfileYet")} size="small" sx={isAvailable ? successChipSx : warningChipSx} />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders the selected target's thread and composer.
function renderConversationPanel({
  conversationState,
  messageText,
  onMessageTextChange,
  onOpenNewSession,
  onSubmit,
  prioritizeInSingleColumn,
  requestState,
  selectedTarget,
  t,
  workspaceId
}: {
  conversationState: PersonaChatConversationViewState;
  messageText: string;
  onMessageTextChange(messageText: string): void;
  onOpenNewSession(): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  prioritizeInSingleColumn: boolean;
  requestState: PersonaChatConversationRequestState;
  selectedTarget: ProfilePreviewTargetRole | undefined;
  t: TFunction<"chat">;
  workspaceId: string;
}): ReactNode {
  if (selectedTarget === undefined) {
    return (
      <Box sx={{ ...glassPanelSx, alignItems: "center", display: "flex", height: { lg: "100%" }, justifyContent: "center", minHeight: { xs: 320, lg: 0 } }}>
        <Typography sx={{ color: "text.secondary" }}>{t("conversation.selectPrompt")}</Typography>
      </Box>
    );
  }
  if (!isTargetChatReady(selectedTarget)) {
    return (
      <Box sx={{ ...glassPanelSx, borderColor: "rgba(245, 158, 11, 0.28)", display: "flex", height: { lg: "100%" }, minHeight: { xs: 320, lg: 0 } }}>
        <Stack spacing={2} sx={{ alignItems: "center", flex: 1, justifyContent: "center", textAlign: "center" }}>
          <Box sx={targetAvatarSx(false)}>{initialsFromName(selectedTarget.displayName)}</Box>
          <Typography sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.2rem", fontWeight: 900 }}>
            {t("conversation.buildBeforeChatTitle")}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6, maxWidth: 420 }}>
            {t("conversation.buildBeforeChatHint")}
          </Typography>
          <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`} variant="contained">
            {t("conversation.openProfileBuild")}
          </Button>
        </Stack>
      </Box>
    );
  }
  if (conversationState.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, height: { lg: "100%" }, minHeight: { xs: 320, lg: 0 } }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography sx={{ color: "text.secondary" }}>{t("conversation.loading")}</Typography>
        </Stack>
      </Box>
    );
  }
  if (conversationState.status === "error") {
    return renderConversationErrorState(conversationState, t);
  }

  const readyConversation =
    conversationState.status === "ready"
      ? conversationState
      : {
          status: "ready" as const,
          messages: [],
          responseStatuses: {},
          targetRole: selectedTarget,
          traceState: unavailableTraceState(workspaceId)
        };
  const canSubmit = messageText.trim().length > 0 && requestState.status !== "submitting";
  const sessionIdentity = deriveSessionIdentity(readyConversation.status === "ready" ? readyConversation.detail : undefined);

  return (
    <Box
      data-testid="chat-conversation-panel"
      sx={{
        ...glassPanelSx,
        borderColor: "rgba(34, 197, 94, 0.28)",
        display: "flex",
        flexDirection: "column",
        height: prioritizeInSingleColumn ? "min(560px, calc(100dvh - 180px))" : { lg: "100%" },
        minHeight: prioritizeInSingleColumn ? 360 : 0,
        overflow: "hidden",
        [CHAT_THREE_COLUMN_QUERY]: { height: "100%", minHeight: 0 }
      }}
    >
      <MessageTimeline
        identity={sessionIdentity}
        messages={readyConversation.messages}
        onNewSession={onOpenNewSession}
        responseStatuses={readyConversation.responseStatuses}
        sessionId={readyConversation.session?.id}
        targetName={selectedTarget.displayName}
        workspaceId={workspaceId}
      />
      {requestState.status === "error" ? renderRequestError(requestState, t) : null}
      {renderComposer({ canSubmit, messageText, onMessageTextChange, onSubmit, requestState, t, targetName: selectedTarget.displayName })}
    </Box>
  );
}

// Renders the immutable message timeline and pending reply indicators.
function MessageTimeline({
  identity,
  messages,
  onNewSession,
  responseStatuses,
  workspaceId,
  sessionId,
  targetName
}: {
  identity: SessionIdentityView;
  messages: readonly PersonaChatMessage[];
  onNewSession(): void;
  responseStatuses: Record<string, PersonaChatResponseStatus>;
  sessionId: string | undefined;
  targetName: string;
  workspaceId: string;
}): ReactNode {
  const { t } = useTranslation("chat");
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const previousMessageSignatureRef = useRef<string | undefined>(undefined);
  const wasNearBottomRef = useRef(true);
  // Polling/scroll signature tracks the chat-visible stream only, so trace-channel rows (S2) never
  // trigger a refresh or auto-scroll (084 §7).
  const chatMessages = messages.filter((message) => message.channel === "chat");
  const latestMessage = chatMessages[chatMessages.length - 1];
  const messageSignature = `${chatMessages.length}:${latestMessage?.id ?? "empty"}:${latestMessage?.sender ?? "none"}:${latestMessage?.replyStatus ?? "none"}`;

  // Keeps initial loads and near-bottom updates pinned to the latest durable message.
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (scrollContainer === null) {
      return;
    }

    const isInitialLoad = previousMessageSignatureRef.current === undefined;
    const latestMessageIsUserAuthored = latestMessage?.sender === "user";
    if (isInitialLoad || latestMessageIsUserAuthored || wasNearBottomRef.current) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight;
      wasNearBottomRef.current = true;
    }

    previousMessageSignatureRef.current = messageSignature;
  }, [latestMessage?.sender, messageSignature]);

  // Records whether the reader is near the newest message before later updates arrive.
  function handleMessageScroll(): void {
    const scrollContainer = scrollContainerRef.current;
    if (scrollContainer === null) {
      return;
    }

    wasNearBottomRef.current = scrollContainer.scrollHeight - scrollContainer.scrollTop - scrollContainer.clientHeight < 80;
  }

  return (
    <Box sx={{ display: "flex", flex: 1, flexDirection: "column", minHeight: 0 }}>
      <Box sx={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)", flexShrink: 0, pb: 1.5 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", justifyContent: "space-between" }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h3" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.12rem", fontWeight: 900 }}>
              {targetName}
            </Typography>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap", mt: 0.4 }}>
              <Typography sx={{ color: "#8a93a8", fontSize: "0.76rem" }}>{t("conversation.header")}</Typography>
              {renderSessionIdentityBadges(identity, t)}
            </Stack>
          </Box>
          <Button
            data-testid="chat-new-session"
            onClick={onNewSession}
            size="small"
            startIcon={<AddCommentOutlinedIcon />}
            sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
            variant="outlined"
          >
            {t("conversation.newSession")}
          </Button>
        </Stack>
      </Box>
      <Box
        data-testid="chat-message-scroll"
        onScroll={handleMessageScroll}
        ref={scrollContainerRef}
        sx={{ display: "flex", flex: 1, flexDirection: "column", gap: 1.35, minHeight: 0, overflowY: "auto", py: 2 }}
      >
        {chatMessages.length === 0 ? (
          <Box sx={{ alignItems: "center", color: "text.secondary", display: "flex", flex: 1, fontSize: "0.95rem", justifyContent: "center", textAlign: "center" }}>
            {t("conversation.empty")}
          </Box>
        ) : (
          // S3 three-way split over the full ordered stream (084 §7 表格): chat-channel rows keep the
          // bubble; assistant trace rows (tool_use thinking) are fully hidden; tool_result trace rows
          // render as localized activity chips (non-bubble). The empty prompt still keys off the
          // chat-channel count so a reply-only trace burst never blanks the timeline.
          messages.map((message) => renderStreamEntry(message, responseStatuses[message.id], workspaceId, sessionId, t))
        )}
      </Box>
    </Box>
  );
}

// Dispatches one ordered stream row to its D2-修订版 presentation (084 §7): chat-channel rows keep
// the bubble; assistant trace rows (tool_use thinking) are never shown in the chat stream; tool_result
// trace rows become a localized activity chip. System trace rows (no chat surface) are skipped.
function renderStreamEntry(
  message: PersonaChatMessage,
  responseStatus: PersonaChatResponseStatus | undefined,
  workspaceId: string,
  sessionId: string | undefined,
  t: TFunction<"chat">
): ReactNode {
  if (message.channel === "chat") {
    return renderMessage(message, responseStatus, workspaceId, sessionId, t);
  }
  if (message.content.kind === "tool_result") {
    return renderToolActivityChip(message, message.content, t);
  }

  return null;
}

// Renders a tool_result trace row as a low-emphasis activity chip on the persona side — an "activity
// trace" between turns, not a spoken bubble. Copy is derived from the structured payload via t()
// (084 §7); rejected/failed lookups switch to the warning tone.
function renderToolActivityChip(
  message: PersonaChatMessage,
  content: Extract<PersonaChatMessageContent, { kind: "tool_result" }>,
  t: TFunction<"chat">
): ReactNode {
  const descriptor = toolActivityChipDescriptor(content, t);
  if (descriptor === null) {
    return null;
  }

  return (
    <Box key={message.id} data-testid="chat-tool-activity" sx={{ display: "flex", justifyContent: "flex-start", maxWidth: "76%" }}>
      <Chip label={descriptor.label} size="small" sx={descriptor.warning ? toolActivityWarningChipSx : toolActivityChipSx} />
    </Box>
  );
}

// Maps a tool_result payload to its localized activity-chip copy and tone, or null when the row
// carries no chat-stream signal. Search/lookup tools show "已搜索…" style copy with a localized
// memory-section noun; the workspace-roles lookup queries the role registry (not memory) so it gets
// its own copy; history tools collapse to one review line; empty and rejected/failed outcomes get
// their own copy (failed carries the warning tone). D7: the reply-signal terminal tool fires on
// every turn (zero information) so it stays silent in the chat stream — the trace panel still shows
// the full loop.
function toolActivityChipDescriptor(
  content: Extract<PersonaChatMessageContent, { kind: "tool_result" }>,
  t: TFunction<"chat">
): { label: string; warning: boolean } | null {
  if (content.toolKind === "reply_status") {
    return null;
  }
  const name = t(`conversation.toolActivity.toolName.${content.toolName}`, {
    defaultValue: t("conversation.toolActivity.toolName.fallback")
  });
  if (content.status === "rejected" || content.status === "failed") {
    return { label: t("conversation.toolActivity.failed", { name }), warning: true };
  }
  if (content.toolName === "list_workspace_roles") {
    return { label: t("conversation.toolActivity.roles"), warning: false };
  }
  if (content.summary.emptySection === true) {
    return { label: t("conversation.toolActivity.empty", { name }), warning: false };
  }
  if (content.toolName === "get_history_messages" || content.toolName === "list_history_sessions") {
    return { label: t("conversation.toolActivity.history"), warning: false };
  }

  return { label: t("conversation.toolActivity.searched", { name }), warning: false };
}

// Renders one chat message with sender and durable response status.
function renderMessage(
  message: PersonaChatMessage,
  responseStatus: PersonaChatResponseStatus | undefined,
  workspaceId: string,
  sessionId: string | undefined,
  t: TFunction<"chat">
): ReactNode {
  const isUserMessage = message.sender === "user";
  const messageText = personaChatMessageText(message) ?? "";

  return (
    <Box key={message.id} sx={{ alignItems: isUserMessage ? "flex-end" : "flex-start", display: "flex", flexDirection: "column", gap: 0.65 }}>
      <Box
        sx={{
          background: isUserMessage ? "linear-gradient(135deg, rgba(34, 197, 94, 0.28), rgba(45, 212, 191, 0.20))" : "rgba(255, 255, 255, 0.055)",
          border: `1px solid ${isUserMessage ? "rgba(74, 222, 128, 0.28)" : "rgba(255, 255, 255, 0.10)"}`,
          borderRadius: 2,
          color: "#F5F7FB",
          maxWidth: "76%",
          p: 1.35
        }}
      >
        <Typography sx={{ whiteSpace: "pre-wrap" }}>{messageText}</Typography>
      </Box>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap", justifyContent: isUserMessage ? "flex-end" : "flex-start", maxWidth: "76%" }}>
        <Typography sx={{ color: "#8a93a8", fontSize: "0.72rem", fontWeight: 800 }}>{isUserMessage ? t("conversation.senderUser") : t("common:terms.persona")}</Typography>
        <Chip label={formatIsoDateTime(message.createdAt)} size="small" sx={neutralChipSx} />
        {message.replyStatus === undefined ? null : <Chip label={replyStatusLabel(message.replyStatus)} size="small" sx={replyStatusChipSx(message.replyStatus)} />}
      </Stack>
      {isUserMessage && responseStatus !== undefined ? renderResponseStatus(responseStatus, workspaceId, sessionId, t) : null}
      {!isUserMessage && shouldWarnLongPersonaReply(messageText) ? (
        <Alert role="status" severity="warning" sx={{ ...inlineAlertSx, maxWidth: "76%" }}>
          {t("conversation.longReplyWarning")}
        </Alert>
      ) : null}
    </Box>
  );
}

// Renders the durable reply-generation status for a user message.
function renderResponseStatus(responseStatus: PersonaChatResponseStatus, workspaceId: string, sessionId: string | undefined, t: TFunction<"chat">): ReactNode {
  if (responseStatus.status === "completed") {
    return (
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip label={t("conversation.replyCompleted")} size="small" sx={successChipSx} />
        {responseStatus.traceId === undefined || sessionId === undefined ? null : (
          <Button
            LinkComponent={Link}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}/${encodeURIComponent(responseStatus.userMessageId)}`}
            size="small"
            variant="outlined"
          >
            {t("conversation.openTrace")}
          </Button>
        )}
      </Box>
    );
  }
  if (responseStatus.status === "failed") {
    return (
      <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
        <Chip label={t("conversation.replyFailed")} size="small" sx={errorChipSx} />
        <Typography sx={{ color: "text.secondary" }}>{t("conversation.replyFailedHint")}</Typography>
      </Stack>
    );
  }

  return <Chip label={t("conversation.replyPending")} size="small" sx={{ ...warningChipSx, alignSelf: "flex-start" }} />;
}

// Renders the user message composer.
function renderComposer({
  canSubmit,
  messageText,
  onMessageTextChange,
  onSubmit,
  requestState,
  t,
  targetName
}: {
  canSubmit: boolean;
  messageText: string;
  onMessageTextChange(messageText: string): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  requestState: PersonaChatConversationRequestState;
  t: TFunction<"chat">;
  targetName: string;
}): ReactNode {
  return (
    <Box component="form" data-testid="chat-composer" onSubmit={onSubmit} sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)", flexShrink: 0, pt: 1.5 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25} sx={{ alignItems: "flex-start" }}>
        <TextField
          disabled={requestState.status === "submitting"}
          fullWidth
          id="persona-chat-message"
          label={t("composer.messageLabel")}
          minRows={2}
          multiline
          onChange={(event) => onMessageTextChange(event.target.value)}
          placeholder={t("composer.messagePlaceholder", { name: targetName })}
          value={messageText}
        />
        <Button disabled={!canSubmit} endIcon={<SendOutlinedIcon />} sx={{ minHeight: 44, whiteSpace: "nowrap" }} type="submit" variant="contained">
          {requestState.status === "submitting" ? t("composer.sending") : t("composer.send")}
        </Button>
      </Stack>
    </Box>
  );
}

interface SessionIdentityView {
  counterpartRoleName?: string;
  mode?: InterlocutorMode;
}

// Derives the current session's identity badge inputs from the loaded session detail read model.
function deriveSessionIdentity(detail: PersonaChatSessionDetailResponse | undefined): SessionIdentityView {
  if (detail === undefined) {
    return {};
  }

  return {
    ...(detail.session.interlocutorMode === undefined ? {} : { mode: detail.session.interlocutorMode }),
    ...(detail.counterpartRole === undefined ? {} : { counterpartRoleName: detail.counterpartRole.displayName })
  };
}

// Renders the Conversation-header identity badges: roleplay shows the played counterpart, self shows a
// self badge plus the resolved counterpart name when the backend bound one.
function renderSessionIdentityBadges(identity: SessionIdentityView, t: TFunction<"chat">): ReactNode {
  if (identity.mode === undefined) {
    return null;
  }
  if (identity.mode === "roleplay") {
    return (
      <Chip
        data-testid="chat-session-identity-badge"
        label={t("identityBadge.roleplay", { name: identity.counterpartRoleName ?? t("identityBadge.roleplayUnknown") })}
        size="small"
        sx={infoChipSx}
      />
    );
  }

  return (
    <>
      <Chip data-testid="chat-session-identity-badge" label={t("identityBadge.self")} size="small" sx={neutralChipSx} />
      {identity.counterpartRoleName === undefined ? null : (
        <Chip label={identity.counterpartRoleName} size="small" sx={neutralChipSx} />
      )}
    </>
  );
}

// Renders the four collapsible memory context blocks for the selected conversation.
function renderMemoryContextPanel({
  conversationState,
  expanded,
  importOwnerRolesState,
  importState,
  onCreatePerson,
  onImportOwnerRoleIdChange,
  onOpenImport,
  onToggle,
  selectedImportOwnerRoleId,
  selectedTarget,
  selfPersonExists,
  sessionListState,
  t,
  workspaceId
}: {
  conversationState: PersonaChatConversationViewState;
  expanded: boolean;
  importOwnerRolesState: PersonaChatImportOwnerRolesViewState;
  importState: PersonaChatImportRequestState;
  onCreatePerson?: (() => void) | undefined;
  onImportOwnerRoleIdChange(roleId: string): void;
  onOpenImport(): void;
  onToggle(): void;
  selectedImportOwnerRoleId: string;
  selectedTarget: ProfilePreviewTargetRole | undefined;
  selfPersonExists: boolean;
  sessionListState: PersonaChatSessionListViewState;
  t: TFunction<"chat">;
  workspaceId: string;
}): ReactNode {
  const readyConversation = conversationState.status === "ready" ? conversationState : undefined;
  const currentReply = deriveCurrentReplyContext(readyConversation);
  // Roleplay sessions never write memory (data layer returns 403 ROLEPLAY_SESSION_IMPORT_FORBIDDEN); the
  // UX first layer removes the entire import entry so users are never offered a memory-write action that would fail.
  const isRoleplaySession = readyConversation?.session?.interlocutorMode === "roleplay";

  return (
    <CollapsiblePanel
      bodySx={{ overflowY: { lg: "auto" }, pr: 0.5 }}
      contentId="chat-memory-context-content"
      expanded={expanded}
      fillHeight
      onToggle={onToggle}
      shellSx={{ borderColor: "rgba(34, 197, 94, 0.28)" }}
      title={t("memoryContext.title")}
      titleSx={panelEyebrowSx}
      titleTestId="chat-memory-context-title"
    >
      <Stack spacing={1.2}>
        {sessionListState.status === "error" ? (
          <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
            {t("memoryContext.historyUnavailable")}
          </Alert>
        ) : null}
        {renderReplyStatusAccordion(currentReply.replyStatus, t)}
        {renderMemoryUsedAccordion(currentReply.memorySections, t)}
        {renderActiveVersionAccordion(selectedTarget ?? readyConversation?.targetRole, t)}
        {isRoleplaySession ? (
          <Box data-testid="chat-roleplay-import-disabled" sx={noticePanelSx}>
            {t("memoryContext.roleplayImportDisabled")}
          </Box>
        ) : (
          renderImportMemoryAccordion({
            conversation: readyConversation,
            importOwnerRolesState,
            importState,
            onCreatePerson,
            onImportOwnerRoleIdChange,
            onOpenImport,
            selectedImportOwnerRoleId,
            selectedTarget,
            selfPersonExists,
            t,
            workspaceId
          })
        )}
      </Stack>
    </CollapsiblePanel>
  );
}

// Renders the collapsible reply-status block.
function renderReplyStatusAccordion(replyStatus: PersonaChatMessage["replyStatus"] | undefined, t: TFunction<"chat">): ReactNode {
  return (
    <MemoryContextAccordion defaultExpanded id="reply-status" title={t("memoryContext.replyStatusTitle")}>
      <Chip
        label={replyStatus === undefined ? t("memoryContext.noReplyYet") : replyStatusLabel(replyStatus)}
        size="small"
        sx={replyStatus === undefined ? neutralChipSx : replyStatusChipSx(replyStatus)}
      />
    </MemoryContextAccordion>
  );
}

// Renders the collapsible memory-section block.
function renderMemoryUsedAccordion(memorySections: readonly MemorySectionKey[], t: TFunction<"chat">): ReactNode {
  return (
    <MemoryContextAccordion defaultExpanded id="memory-used" title={t("memoryContext.memoryUsedTitle")}>
      {memorySections.length === 0 ? (
        <Typography sx={{ color: "text.secondary", fontSize: "0.84rem" }}>{t("memoryContext.noMemoryUsed")}</Typography>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.8 }}>
          {memorySections.map((section) => (
            <Chip key={section} label={memorySectionLabel(section, t)} size="small" sx={infoChipSx} />
          ))}
        </Box>
      )}
    </MemoryContextAccordion>
  );
}

// Renders the collapsible active profile version block.
function renderActiveVersionAccordion(targetRole: ProfilePreviewTargetRole | undefined, t: TFunction<"chat">): ReactNode {
  return (
    <MemoryContextAccordion defaultExpanded id="active-version" title={t("memoryContext.activeVersionTitle")}>
      {targetRole?.activeCommitNumber === undefined ? (
        <Typography sx={{ color: "text.secondary", fontSize: "0.84rem" }}>{t("memoryContext.noActiveVersion")}</Typography>
      ) : (
        <Stack spacing={0.8}>
          <Chip label={t("memoryContext.version", { number: targetRole.activeCommitNumber })} size="small" sx={successChipSx} />
          <Typography sx={{ color: "text.secondary", fontSize: "0.84rem" }}>
            {t("memoryContext.updated", {
              value: targetRole.activeCommitCreatedAt === undefined ? t("memoryContext.updatedUnknown") : formatIsoDateTime(targetRole.activeCommitCreatedAt)
            })}
          </Typography>
        </Stack>
      )}
    </MemoryContextAccordion>
  );
}

// Renders the collapsible explicit import entry block.
function renderImportMemoryAccordion({
  conversation,
  importOwnerRolesState,
  importState,
  onCreatePerson,
  onImportOwnerRoleIdChange,
  onOpenImport,
  selectedImportOwnerRoleId,
  selectedTarget,
  selfPersonExists,
  t,
  workspaceId
}: {
  conversation: Extract<PersonaChatConversationViewState, { status: "ready" }> | undefined;
  importOwnerRolesState: PersonaChatImportOwnerRolesViewState;
  importState: PersonaChatImportRequestState;
  onCreatePerson?: (() => void) | undefined;
  onImportOwnerRoleIdChange(roleId: string): void;
  onOpenImport(): void;
  selectedImportOwnerRoleId: string;
  selectedTarget: ProfilePreviewTargetRole | undefined;
  selfPersonExists: boolean;
  t: TFunction<"chat">;
  workspaceId: string;
}): ReactNode {
  const canImport = conversation?.session !== undefined && conversation.messages.length > 0;
  const targetRoleId = conversation?.targetRole.id ?? selectedTarget?.id;
  const eligibleOwnerRoles = importOwnerRolesState.status === "ready" ? getEligibleImportOwnerRoles(targetRoleId, importOwnerRolesState.roles) : [];
  const selectedOwnerRole = eligibleOwnerRoles.find((role) => role.id === selectedImportOwnerRoleId);

  return (
    <MemoryContextAccordion defaultExpanded id="import-memory" title={t("import.accordionTitle")}>
      <Stack spacing={1}>
        {!canImport ? (
          <Button disabled startIcon={<LibraryAddOutlinedIcon />} size="small" variant="contained">
            {t("import.action")}
          </Button>
        ) : renderImportOwnerControl({
          eligibleOwnerRoles,
          importOwnerRolesState,
          importState,
          onCreatePerson,
          onImportOwnerRoleIdChange,
          onOpenImport,
          selectedImportOwnerRoleId,
          selectedOwnerRole,
          selfPersonExists,
          t
        })}
        {!canImport ? <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>{t("import.needMessage")}</Typography> : null}
        {importState.status === "submitting" ? <Alert severity="info" sx={inlineAlertSx}>{t("import.submitting")}</Alert> : null}
        {importState.status === "error" ? renderRequestError(importState, t) : null}
        {importState.status === "succeeded" ? renderImportSuccess(importState.result, workspaceId, t) : null}
      </Stack>
    </MemoryContextAccordion>
  );
}

// Renders the owner picker or a create-my-person fallback for explicit memory import.
function renderImportOwnerControl({
  eligibleOwnerRoles,
  importOwnerRolesState,
  importState,
  onCreatePerson,
  onImportOwnerRoleIdChange,
  onOpenImport,
  selectedImportOwnerRoleId,
  selectedOwnerRole,
  selfPersonExists,
  t
}: {
  eligibleOwnerRoles: WorkspaceRole[];
  importOwnerRolesState: PersonaChatImportOwnerRolesViewState;
  importState: PersonaChatImportRequestState;
  onCreatePerson?: (() => void) | undefined;
  onImportOwnerRoleIdChange(roleId: string): void;
  onOpenImport(): void;
  selectedImportOwnerRoleId: string;
  selectedOwnerRole: WorkspaceRole | undefined;
  selfPersonExists: boolean;
  t: TFunction<"chat">;
}): ReactNode {
  if (importOwnerRolesState.status === "loading") {
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <CircularProgress size={16} />
        <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>{t("import.loadingOwners")}</Typography>
      </Stack>
    );
  }
  if (importOwnerRolesState.status === "error") {
    return renderRequestError(importOwnerRolesState, t);
  }
  if (eligibleOwnerRoles.length === 0) {
    return (
      <Stack spacing={1}>
        <Alert severity="warning" sx={inlineAlertSx}>
          {t("import.needSeparateOwner")}
        </Alert>
        {onCreatePerson === undefined ? null : (
          <Button
            data-testid="chat-create-owner-person"
            onClick={onCreatePerson}
            startIcon={<LibraryAddOutlinedIcon />}
            size="small"
            variant="contained"
          >
            {t("import.createPersonPrimary")}
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Stack spacing={1}>
      {eligibleOwnerRoles.length === 1 ? (
        <Chip label={t("import.ownerChip", { name: selectedOwnerRole?.displayName ?? eligibleOwnerRoles[0]?.displayName ?? t("import.ownerUnknown") })} size="small" sx={neutralChipSx} />
      ) : (
        <FormControl size="small" sx={{ minWidth: "100%" }}>
          <InputLabel id="chat-import-owner-label">{t("import.ownerLabel")}</InputLabel>
          <Select
            label={t("import.ownerLabel")}
            labelId="chat-import-owner-label"
            onChange={(event: SelectChangeEvent) => onImportOwnerRoleIdChange(event.target.value)}
            value={selectedImportOwnerRoleId}
          >
            {eligibleOwnerRoles.map((role) => (
              <MenuItem key={role.id} value={role.id}>
                {ownerRoleOptionLabel(role, t)}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
      <Button
        disabled={selectedImportOwnerRoleId.length === 0 || importState.status === "submitting"}
        onClick={onOpenImport}
        startIcon={<LibraryAddOutlinedIcon />}
        size="small"
        variant="contained"
      >
        {t("import.action")}
      </Button>
      {onCreatePerson === undefined || selfPersonExists ? null : (
        <Button data-testid="chat-create-owner-person" onClick={onCreatePerson} size="small" variant="text">
          {t("import.createPersonSecondary")}
        </Button>
      )}
    </Stack>
  );
}

// Labels a memory-owner option, marking the user's own self persona so it reads as the default choice.
function ownerRoleOptionLabel(role: WorkspaceRole, t: TFunction<"chat">): string {
  return role.identityKind === "user_self" ? t("import.selfOptionLabel", { name: role.displayName }) : role.displayName;
}

// Renders the confirmation dialog for the explicit memory import action.
function renderImportDialog({
  conversationState,
  disablePortalForServerRender,
  importOwnerRolesState,
  importState,
  onCancelImport,
  onConfirmImport,
  selectedImportOwnerRoleId,
  selectedTarget,
  t
}: {
  conversationState: PersonaChatConversationViewState;
  disablePortalForServerRender: boolean;
  importOwnerRolesState: PersonaChatImportOwnerRolesViewState;
  importState: PersonaChatImportRequestState;
  onCancelImport(): void;
  onConfirmImport(): void;
  selectedImportOwnerRoleId: string;
  selectedTarget: ProfilePreviewTargetRole | undefined;
  t: TFunction<"chat">;
}): ReactNode {
  const targetRoleId = conversationState.status === "ready" ? conversationState.targetRole.id : selectedTarget?.id;
  const eligibleOwnerRoles = importOwnerRolesState.status === "ready" ? getEligibleImportOwnerRoles(targetRoleId, importOwnerRolesState.roles) : [];
  const selectedOwnerRole = eligibleOwnerRoles.find((role) => role.id === selectedImportOwnerRoleId);

  return (
    <Dialog
      disablePortal={disablePortalForServerRender}
      fullWidth
      maxWidth="sm"
      onClose={onCancelImport}
      open={importState.status === "confirming"}
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: "blur(3px)",
            backgroundColor: "rgba(2, 6, 23, 0.62)"
          }
        },
        paper: {
          sx: {
            backdropFilter: "blur(18px)",
            background: "rgba(12, 16, 32, 0.96)",
            border: "1px solid rgba(34, 211, 238, 0.22)",
            borderRadius: 3,
            boxShadow: "0 28px 90px rgba(0, 0, 0, 0.58)",
            color: "text.primary"
          }
        }
      }}
    >
      <DialogTitle>{t("importDialog.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.25} sx={{ pt: 1 }}>
          <Typography>{t("importDialog.line1")}</Typography>
          <Typography>{t("importDialog.line2")}</Typography>
          <Typography>{t("importDialog.line3")}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{t("importDialog.memoryOwner", { name: selectedOwnerRole?.displayName ?? t("importDialog.selectOwnerFallback") })}</Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancelImport} variant="outlined">
          {t("importDialog.cancel")}
        </Button>
        <Button disabled={selectedImportOwnerRoleId.length === 0} onClick={onConfirmImport} variant="contained">
          {t("importDialog.confirm")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Renders the zero-free-text session-identity dialog opened by the header new-conversation button. self
// speaks as the user (backend binds user_self); roleplay makes the user play an existing role and requires a
// counterpart pick (any registry role except the current target). Confirm starts the durable conversation.
function renderIdentityDialog({
  disablePortalForServerRender,
  identity,
  selectedTarget,
  t
}: {
  disablePortalForServerRender: boolean;
  identity: PersonaChatIdentityControls;
  selectedTarget: ProfilePreviewTargetRole | undefined;
  t: TFunction<"chat">;
}): ReactNode {
  const eligibleCounterpartRoles = identity.rolesState.status === "ready" ? identity.rolesState.roles.filter((role) => role.id !== selectedTarget?.id) : [];
  const selfRole = identity.rolesState.status === "ready" ? identity.rolesState.roles.find((role) => role.identityKind === "user_self") : undefined;
  const roleplayMissingCounterpart = identity.mode === "roleplay" && identity.counterpartRoleId.length === 0;
  const confirmDisabled = identity.requestState.status === "submitting" || roleplayMissingCounterpart;

  return (
    <Dialog
      disablePortal={disablePortalForServerRender}
      fullWidth
      maxWidth="sm"
      onClose={identity.onClose}
      open={identity.dialogOpen}
      slotProps={{
        backdrop: {
          sx: {
            backdropFilter: "blur(3px)",
            backgroundColor: "rgba(2, 6, 23, 0.62)"
          }
        },
        paper: {
          sx: {
            backdropFilter: "blur(18px)",
            background: "rgba(12, 16, 32, 0.96)",
            border: "1px solid rgba(34, 211, 238, 0.22)",
            borderRadius: 3,
            boxShadow: "0 28px 90px rgba(0, 0, 0, 0.58)",
            color: "text.primary"
          }
        }
      }}
    >
      <DialogTitle>{t("identityDialog.title")}</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          <Typography sx={{ color: "text.secondary" }}>{t("identityDialog.subtitle")}</Typography>
          <FormControl>
            <FormLabel id="chat-identity-mode-label" sx={{ fontWeight: 800 }}>
              {t("identityDialog.modeLabel")}
            </FormLabel>
            <RadioGroup
              aria-labelledby="chat-identity-mode-label"
              name="chat-identity-mode"
              onChange={(event) => identity.onModeChange(event.target.value === "roleplay" ? "roleplay" : "self")}
              value={identity.mode}
            >
              <FormControlLabel
                control={<Radio data-testid="chat-identity-mode-self" />}
                label={
                  <Box>
                    <Typography sx={{ fontWeight: 700 }}>{t("identityDialog.selfOption")}</Typography>
                    {selfRole === undefined ? null : (
                      <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>{t("identityDialog.selfHint", { name: selfRole.displayName })}</Typography>
                    )}
                  </Box>
                }
                value="self"
              />
              <FormControlLabel
                control={<Radio data-testid="chat-identity-mode-roleplay" />}
                label={<Typography sx={{ fontWeight: 700 }}>{t("identityDialog.roleplayOption")}</Typography>}
                value="roleplay"
              />
            </RadioGroup>
          </FormControl>
          {identity.mode === "roleplay" ? renderIdentityCounterpartControl({ eligibleCounterpartRoles, identity, t }) : null}
          {identity.requestState.status === "error" ? renderRequestError(identity.requestState, t) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={identity.requestState.status === "submitting"} onClick={identity.onClose} variant="outlined">
          {t("identityDialog.cancel")}
        </Button>
        <Button data-testid="chat-identity-confirm" disabled={confirmDisabled} onClick={identity.onConfirm} variant="contained">
          {identity.requestState.status === "submitting" ? t("identityDialog.creating") : t("identityDialog.start")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// Renders the roleplay counterpart picker (loading/error/empty aware) for the identity dialog.
function renderIdentityCounterpartControl({
  eligibleCounterpartRoles,
  identity,
  t
}: {
  eligibleCounterpartRoles: WorkspaceRole[];
  identity: PersonaChatIdentityControls;
  t: TFunction<"chat">;
}): ReactNode {
  if (identity.rolesState.status === "loading") {
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <CircularProgress size={16} />
        <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{t("identityDialog.loadingRoles")}</Typography>
      </Stack>
    );
  }
  if (identity.rolesState.status === "error") {
    return renderRequestError(identity.rolesState, t);
  }
  if (eligibleCounterpartRoles.length === 0) {
    return (
      <Box data-testid="chat-identity-no-roles" sx={noticePanelSx}>
        {t("identityDialog.noRoles")}
      </Box>
    );
  }

  return (
    <FormControl size="small" sx={{ minWidth: "100%" }}>
      <InputLabel id="chat-identity-counterpart-label">{t("identityDialog.counterpartLabel")}</InputLabel>
      <Select
        data-testid="chat-identity-counterpart-select"
        label={t("identityDialog.counterpartLabel")}
        labelId="chat-identity-counterpart-label"
        onChange={(event: SelectChangeEvent) => identity.onCounterpartChange(event.target.value)}
        value={identity.counterpartRoleId}
      >
        {eligibleCounterpartRoles.map((role) => (
          <MenuItem key={role.id} value={role.id}>
            {role.displayName}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

// Renders the durable source/profile-build result returned by explicit import.
function renderImportSuccess(result: AgentChatTranscriptImportResult, workspaceId: string, t: TFunction<"chat">): ReactNode {
  return (
    <Alert severity="success" sx={inlineAlertSx}>
      <Stack spacing={1}>
        <Typography sx={{ fontWeight: 800 }}>{t("importSuccess.title")}</Typography>
        {result.sessionSummary === undefined ? null : (
          <Box data-testid="chat-import-session-summary">
            <Typography sx={{ color: "text.secondary", fontSize: "0.72rem", fontWeight: 800, textTransform: "uppercase" }}>
              {t("importSuccess.summaryLabel")}
            </Typography>
            <Typography sx={{ fontSize: "0.84rem" }}>{result.sessionSummary}</Typography>
          </Box>
        )}
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 0.8 }}>
          <Chip label={t("importSuccess.newSource")} size="small" sx={successChipSx} />
          <Chip label={t("importSuccess.profileBuildQueued")} size="small" sx={neutralChipSx} />
          <Chip label={t("importSuccess.messageCount", { count: result.canonicalMessageCount })} size="small" sx={neutralChipSx} />
        </Box>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 0.8 }}>
          <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`} size="small" variant="outlined">
            {t("importSuccess.openProfileBuild")}
          </Button>
          <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`} size="small" variant="outlined">
            {t("importSuccess.openTrace")}
          </Button>
        </Box>
      </Stack>
    </Alert>
  );
}

interface MemoryContextAccordionProps {
  children: ReactNode;
  defaultExpanded?: boolean;
  id: string;
  title: string;
}

// Renders one accessible MUI Accordion block in the memory context panel.
function MemoryContextAccordion({ children, defaultExpanded = false, id, title }: MemoryContextAccordionProps): ReactNode {
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters slotProps={{ heading: { component: "h3" } }} sx={accordionSx}>
      <AccordionSummary aria-controls={`${id}-content`} expandIcon={<ExpandMoreIcon />} id={`${id}-header`} sx={accordionSummarySx}>
        <Typography sx={{ fontWeight: 900 }}>{title}</Typography>
      </AccordionSummary>
      <AccordionDetails sx={{ px: 1.1, py: 1.25 }}>{children}</AccordionDetails>
    </Accordion>
  );
}

// Derives current reply status and memory-section labels from persisted messages and trace rows.
function deriveCurrentReplyContext(conversation: Extract<PersonaChatConversationViewState, { status: "ready" }> | undefined): {
  memorySections: MemorySectionKey[];
  replyStatus?: PersonaChatMessage["replyStatus"];
} {
  if (conversation === undefined) {
    return { memorySections: [] };
  }
  const personaMessages = conversation.messages.filter((message) => message.sender === "assistant" && message.channel === "chat");
  const latestPersonaMessage = personaMessages[personaMessages.length - 1];
  const traceData = conversation.traceState.status === "ready" ? conversation.traceState.data : undefined;
  const latestTrace = traceData?.traces[traceData.traces.length - 1];
  const replyStatus = latestPersonaMessage?.replyStatus ?? latestTrace?.replyStatus;
  const memorySections = traceData === undefined || latestTrace === undefined ? [] : deriveMemorySections(traceData.toolCalls, latestTrace.userMessageId);

  return {
    memorySections,
    ...(replyStatus === undefined ? {} : { replyStatus })
  };
}

// Maps profile-read tool calls for one reply into five visible memory domains.
function deriveMemorySections(
  toolCalls: Extract<TraceConsoleChatDetailState, { status: "ready" }>["data"]["toolCalls"],
  userMessageId: string
): MemorySectionKey[] {
  const sections = new Set<MemorySectionKey>();
  for (const toolCall of toolCalls) {
    if (toolCall.toolKind !== "profile_read" || toolCall.userMessageId !== userMessageId) {
      continue;
    }
    for (const section of parseMemorySections(toolCall.inputSummary, toolCall.toolName)) {
      sections.add(section);
    }
  }

  const orderedSections: MemorySectionKey[] = ["role_profile", "dialogue_style", "decision_action", "relationship_memory", "topic_memory"];

  return orderedSections.filter((section) => sections.has(section));
}

// Parses a profile-read tool call into visible memory sections without exposing internal IDs.
function parseMemorySections(inputSummary: Record<string, unknown>, toolName: string): MemorySectionKey[] {
  const sections = new Set<MemorySectionKey>();

  // Legacy single-section pass-through (retained for pre-v2 rows still in history).
  if (isMemorySectionKey(inputSummary.section)) {
    sections.add(inputSummary.section);
  }

  // Voice-Core identity row carries an explicit sections array in inputSummary.sections.
  if (Array.isArray(inputSummary.sections)) {
    for (const value of inputSummary.sections) {
      if (isMemorySectionKey(value)) {
        sections.add(value);
      }
    }
  }

  // v2 tool-name mapping. Identity keeps role_profile + dialogue_style even when the sections array is absent.
  if (toolName === "fetch_persona_identity") {
    sections.add("role_profile");
    sections.add("dialogue_style");
  } else if (toolName.includes("relationship")) {
    sections.add("relationship_memory");
  } else if (toolName.includes("topic")) {
    sections.add("topic_memory");
  } else if (toolName.includes("decision")) {
    sections.add("decision_action");
  }
  // History tools (list_history_sessions/get_history_messages) are episodic and intentionally map to none of the five memory domains.

  return [...sections];
}

// Narrows an unknown value to one of the five visible memory-section keys.
function isMemorySectionKey(value: unknown): value is MemorySectionKey {
  return (
    value === "role_profile" ||
    value === "dialogue_style" ||
    value === "decision_action" ||
    value === "relationship_memory" ||
    value === "topic_memory"
  );
}

// Converts memory section keys into product-facing labels.
function memorySectionLabel(section: MemorySectionKey, t: TFunction<"chat">): string {
  const labelKeys: Record<MemorySectionKey, string> = {
    role_profile: "memorySection.roleProfile",
    dialogue_style: "memorySection.dialogueStyle",
    decision_action: "memorySection.decisionAction",
    relationship_memory: "memorySection.relationshipMemory",
    topic_memory: "memorySection.topicMemory"
  };

  return t(labelKeys[section]);
}

// Renders a profile read error state.
function renderProfileErrorState(state: ProfilePreviewApiErrorState, t: TFunction<"chat">): ReactNode {
  return (
    <Alert severity="error" sx={{ bgcolor: "transparent", border: "1px solid rgba(248, 113, 113, 0.34)", borderRadius: 2 }}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{t("error.contactsUnavailable")}</Typography>
        <Typography>{userFacingErrorMessage(state.message)}</Typography>
      </Stack>
    </Alert>
  );
}

// Renders a conversation read error state.
function renderConversationErrorState(state: PersonaChatApiErrorState, t: TFunction<"chat">): ReactNode {
  return (
    <Alert severity="error" sx={{ bgcolor: "transparent", border: "1px solid rgba(248, 113, 113, 0.34)", borderRadius: 2 }}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{t("error.conversationUnavailable")}</Typography>
        <Typography>{userFacingErrorMessage(state.message)}</Typography>
      </Stack>
    </Alert>
  );
}

// Renders a message-send error without hiding persisted page content.
function renderRequestError(requestState: PersonaChatApiErrorState, t: TFunction<"chat">): ReactNode {
  return (
    <Alert severity="error" sx={{ bgcolor: "transparent", border: "1px solid rgba(248, 113, 113, 0.34)", borderRadius: 2, my: 1 }}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{t("error.actionFailed")}</Typography>
        <Typography>{userFacingErrorMessage(requestState.message)}</Typography>
      </Stack>
    </Alert>
  );
}

// Selects the explicit role, the first ready role, or the first target role.
function resolveSelectedTarget(targetRoles: readonly ProfilePreviewTargetRole[], selectedTargetRoleId: string): ProfilePreviewTargetRole | undefined {
  return (
    targetRoles.find((targetRole) => targetRole.id === selectedTargetRoleId) ??
    targetRoles.find((targetRole) => targetRole.hasActivePersonaDocument) ??
    targetRoles[0]
  );
}

// Selects the target role associated with a deep linked conversation.
function resolveInitialSessionTarget(
  targetRoles: readonly ProfilePreviewTargetRole[],
  sessions: readonly PersonaChatSession[],
  initialSessionId: string
): ProfilePreviewTargetRole | undefined {
  const initialSession = sessions.find((session) => session.id === initialSessionId && session.status !== "deleted");
  if (initialSession === undefined) {
    return undefined;
  }

  return targetRoles.find((targetRole) => targetRole.id === initialSession.targetRoleId);
}

// Returns target roles that can own imported user memory for this selected chat, self persona first.
export function getEligibleImportOwnerRoles(targetRoleId: string | undefined, roles: readonly WorkspaceRole[]): WorkspaceRole[] {
  return roles
    .filter((role) => role.profileClass === "target" && role.id !== targetRoleId)
    .sort((left, right) => ownerRoleSelfRank(left) - ownerRoleSelfRank(right));
}

// Ranks the user's own self persona ahead of imported personas so it becomes the locked default owner.
function ownerRoleSelfRank(role: WorkspaceRole): number {
  return role.identityKind === "user_self" ? 0 : 1;
}

// Resolves the memory-owner selection: keep a still-valid choice, otherwise default to the top (self) candidate.
export function resolveImportOwnerRoleSelection(eligibleOwnerRoles: readonly WorkspaceRole[], currentSelectedId: string): string {
  if (eligibleOwnerRoles.length === 0) {
    return "";
  }
  if (eligibleOwnerRoles.some((role) => role.id === currentSelectedId)) {
    return currentSelectedId;
  }

  return eligibleOwnerRoles[0]?.id ?? "";
}

// Returns true when a target has an active profile version usable for chat.
function isTargetChatReady(targetRole: ProfilePreviewTargetRole): boolean {
  return targetRole.hasActivePersonaDocument && targetRole.activeCommitId !== undefined;
}

// Narrows Persona Chat client results to the shared client error branch.
function isPersonaChatApiErrorState(result: unknown): result is PersonaChatApiErrorState {
  return typeof result === "object" && result !== null && "status" in result && (result as { status?: unknown }).status === "error";
}

// Removes backend resource wording from error messages shown in the product UI.
function userFacingErrorMessage(message: string): string {
  return message.replace(/Product API/gi, "app").replace(/sessions/gi, "conversations").replace(/session/gi, "conversation");
}

// Flags persona replies that are too long to scan comfortably in the chat thread.
function shouldWarnLongPersonaReply(text: string): boolean {
  return countReplySentences(text) > 6 || countVisibleReplyCharacters(text) > 480;
}

// Counts sentence-like segments across English and Chinese punctuation.
function countReplySentences(text: string): number {
  return text
    .split(/[.!?。！？]+/u)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

// Counts non-whitespace visible characters for replies without punctuation.
function countVisibleReplyCharacters(text: string): number {
  return text.replace(/\s+/g, "").length;
}

// Converts API reply status values into compact display labels.
function replyStatusLabel(status: PersonaChatMessage["replyStatus"] | undefined): string {
  if (status === undefined) {
    return "not recorded";
  }

  return status.replace(/_/g, " ");
}

// Maps reply status values to Observatory chip styles.
function replyStatusChipSx(status: PersonaChatMessage["replyStatus"]) {
  if (status === "answered") {
    return successChipSx;
  }
  if (status === "needs_clarification") {
    return warningChipSx;
  }

  return infoChipSx;
}

// Formats an ISO datetime deterministically for dense chat metadata.
function formatIsoDateTime(value: string): string {
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

// Returns stable initials for Persona contact avatars.
function initialsFromName(value: string): string {
  const initials = value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return initials === "" ? "PM" : initials;
}

// Builds the target avatar styling used across chat contact cards.
function targetAvatarSx(isAvailable: boolean) {
  return {
    alignItems: "center",
    background: isAvailable
      ? "radial-gradient(circle at 30% 20%, rgba(74, 222, 128, 0.72), rgba(45, 212, 191, 0.44) 54%, rgba(34, 211, 238, 0.22))"
      : "rgba(255, 255, 255, 0.06)",
    border: `1px solid ${isAvailable ? "rgba(74, 222, 128, 0.42)" : "rgba(255, 255, 255, 0.12)"}`,
    borderRadius: "50%",
    boxShadow: isAvailable ? "0 0 24px rgba(74, 222, 128, 0.20)" : "none",
    color: "#F5F7FB",
    display: "inline-flex",
    flexShrink: 0,
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: "0.72rem",
    fontWeight: 900,
    height: 34,
    justifyContent: "center",
    width: 34
  } as const;
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
} as const;

const nestedPanelSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 2,
  p: 1.35
} as const;

const noticePanelSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(34, 211, 238, 0.18)",
  borderRadius: 1.5,
  color: "text.secondary",
  fontSize: "0.82rem",
  lineHeight: 1.6,
  p: 1.25
} as const;

const inlineAlertSx = {
  bgcolor: "transparent",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 2
} as const;

const panelEyebrowSx = {
  color: "#4ade80",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
} as const;

const accordionSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: "12px !important",
  boxShadow: "none",
  color: "text.primary",
  overflow: "hidden",
  "&::before": { display: "none" }
} as const;

const accordionSummarySx = {
  minHeight: 42,
  px: 1.1,
  py: 0.5,
  "& .MuiAccordionSummary-content": {
    my: 0.6
  }
} as const;

const successChipSx = {
  bgcolor: "rgba(52, 211, 153, 0.15)",
  color: "#6ee7b7"
} as const;

const warningChipSx = {
  bgcolor: "rgba(251, 191, 36, 0.14)",
  color: "#fcd34d"
} as const;

const infoChipSx = {
  bgcolor: "rgba(34, 211, 238, 0.14)",
  color: "#67e8f9"
} as const;

const neutralChipSx = {
  bgcolor: "rgba(148, 163, 184, 0.12)",
  color: "#c7cede"
} as const;

const errorChipSx = {
  bgcolor: "rgba(248, 113, 113, 0.16)",
  color: "#fca5a5"
} as const;

// Tool-activity chips read as a faint "activity trace" between turns: transparent fill, hairline
// border, sub-body font size and reduced opacity so they never compete with spoken bubbles.
const toolActivityChipSx = {
  bgcolor: "transparent",
  border: "1px solid rgba(148, 163, 184, 0.20)",
  color: "#8a93a8",
  fontSize: "0.68rem",
  height: 22,
  opacity: 0.85
} as const;

const toolActivityWarningChipSx = {
  bgcolor: "transparent",
  border: "1px solid rgba(251, 191, 36, 0.30)",
  color: "#fcd34d",
  fontSize: "0.68rem",
  height: 22,
  opacity: 0.9
} as const;
