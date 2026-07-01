// Client-rendered durable Persona Chat session detail page with persisted messages.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import LibraryAddOutlinedIcon from "@mui/icons-material/LibraryAddOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  type SelectChangeEvent,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type {
  AgentChatTranscriptImportResult,
  PersonaChatMessage,
  PersonaChatResponseStatus,
  PersonaChatSessionDetailResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import {
  getPersonaChatResponseStatus,
  getPersonaChatSessionDetail,
  importPersonaChatTranscript,
  listPersonaChatMessages,
  listWorkspaceRolesForChat,
  sendPersonaChatMessage,
  type PersonaChatApiErrorState
} from "./persona-chat-client";

interface PersonaChatSessionPageProps {
  sessionId: string;
  workspaceId: string;
}

interface PersonaChatSessionContentProps {
  importState: PersonaChatImportRequestState;
  messageText: string;
  onCancelImport(): void;
  onConfirmImport(): void;
  onImportOwnerRoleIdChange(roleId: string): void;
  onMessageTextChange(messageText: string): void;
  onOpenImport(): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  requestState: PersonaChatSessionRequestState;
  selectedImportOwnerRoleId: string;
  sessionId: string;
  state: PersonaChatSessionViewState;
  workspaceId: string;
}

type PersonaChatSessionViewState =
  | { status: "loading" }
  | {
      status: "ready";
      detail: PersonaChatSessionDetailResponse;
      importOwnerRoles: WorkspaceRole[];
      messages: PersonaChatMessage[];
      responseStatuses: Record<string, PersonaChatResponseStatus>;
    }
  | PersonaChatApiErrorState;

type PersonaChatSessionRequestState = { status: "idle" } | { status: "submitting" } | PersonaChatApiErrorState;
type PersonaChatImportRequestState =
  | { status: "idle" }
  | { status: "confirming" }
  | { status: "submitting" }
  | { status: "succeeded"; result: AgentChatTranscriptImportResult }
  | PersonaChatApiErrorState;

const chatImportPolicyVersion = "persona-memory-v10-p0";
const chatImportPromptVersion = "prompt.agent-chat-import.v1";

// Renders the stateful Persona Chat session detail page inside the workspace shell.
export function PersonaChatSessionPage({ sessionId, workspaceId }: PersonaChatSessionPageProps): ReactNode {
  const [viewState, setViewState] = useState<PersonaChatSessionViewState>({ status: "loading" });
  const [requestState, setRequestState] = useState<PersonaChatSessionRequestState>({ status: "idle" });
  const [importState, setImportState] = useState<PersonaChatImportRequestState>({ status: "idle" });
  const [messageText, setMessageText] = useState("");
  const [selectedImportOwnerRoleId, setSelectedImportOwnerRoleId] = useState("");

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    setImportState({ status: "idle" });
    setSelectedImportOwnerRoleId("");
    void loadSessionView(workspaceId, sessionId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [sessionId, workspaceId]);

  useEffect(() => {
    if (viewState.status !== "ready") {
      return;
    }
    const eligibleRoles = getEligibleImportOwnerRoles(viewState.detail, viewState.importOwnerRoles);
    if (eligibleRoles.length === 0) {
      setSelectedImportOwnerRoleId("");
      return;
    }
    if (!eligibleRoles.some((role) => role.id === selectedImportOwnerRoleId)) {
      setSelectedImportOwnerRoleId(eligibleRoles[0]?.id ?? "");
    }
  }, [selectedImportOwnerRoleId, viewState]);

  // Submits one user-authored message and keeps the page on durable pending state.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const trimmedMessageText = messageText.trim();
    if (trimmedMessageText.length === 0 || requestState.status === "submitting") {
      return;
    }

    setRequestState({ status: "submitting" });
    const result = await sendPersonaChatMessage(workspaceId, sessionId, { messageText: trimmedMessageText });
    if (isPersonaChatApiErrorState(result)) {
      setRequestState(result);
      return;
    }

    setMessageText("");
    setRequestState({ status: "idle" });
    setViewState((current) => {
      if (current.status !== "ready") {
        return current;
      }

      return {
        ...current,
        messages: [...current.messages, result.message],
        responseStatuses: {
          ...current.responseStatuses,
          [result.message.id]: result.responseStatus
        }
      };
    });
  }

  // Opens the explicit import confirmation dialog for a non-empty persisted session.
  function handleOpenImport(): void {
    if (viewState.status !== "ready" || viewState.messages.length === 0 || importState.status === "submitting") {
      return;
    }

    setImportState({ status: "confirming" });
  }

  // Closes the import confirmation dialog without writing product state.
  function handleCancelImport(): void {
    if (importState.status === "confirming") {
      setImportState({ status: "idle" });
    }
  }

  // Confirms explicit chat transcript import through the Product API.
  async function handleConfirmImport(): Promise<void> {
    if (viewState.status !== "ready" || selectedImportOwnerRoleId.length === 0 || importState.status === "submitting") {
      return;
    }

    setImportState({ status: "submitting" });
    const result = await importPersonaChatTranscript(workspaceId, {
      sessionId,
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

  return (
    <AppShell activeRoute="chat" workspaceId={workspaceId}>
      <PersonaChatSessionContent
        importState={importState}
        messageText={messageText}
        onCancelImport={handleCancelImport}
        onConfirmImport={() => {
          void handleConfirmImport();
        }}
        onImportOwnerRoleIdChange={setSelectedImportOwnerRoleId}
        onMessageTextChange={setMessageText}
        onOpenImport={handleOpenImport}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        requestState={requestState}
        selectedImportOwnerRoleId={selectedImportOwnerRoleId}
        sessionId={sessionId}
        state={viewState}
        workspaceId={workspaceId}
      />
    </AppShell>
  );
}

// Renders the session detail content states.
export function PersonaChatSessionContent({
  importState,
  messageText,
  onCancelImport,
  onConfirmImport,
  onImportOwnerRoleIdChange,
  onMessageTextChange,
  onOpenImport,
  onSubmit,
  requestState,
  selectedImportOwnerRoleId,
  sessionId,
  state,
  workspaceId
}: PersonaChatSessionContentProps): ReactNode {
  const canSubmit = messageText.trim().length > 0 && requestState.status !== "submitting" && state.status === "ready";

  return (
    <Stack spacing={3}>
      <Stack spacing={1.5}>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.75}>
            <Typography component="h2" variant="h1">
              Persona Chat Session
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
              Durable chat messages for a target role with an active PersonaDocument.
            </Typography>
          </Stack>
          <Button
            LinkComponent={Link}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/chat`}
            startIcon={<ArrowBackIcon />}
            sx={{ alignSelf: "flex-start" }}
            variant="outlined"
          >
            Back to Chat
          </Button>
        </Box>
        <Chip label={sessionId} size="small" sx={{ alignSelf: "flex-start" }} />
      </Stack>

      {renderViewState(state, workspaceId)}
      {state.status === "ready"
        ? renderTranscriptImport({
            importState,
            onCancelImport,
            onConfirmImport,
            onImportOwnerRoleIdChange,
            onOpenImport,
            selectedImportOwnerRoleId,
            state,
            workspaceId
          })
        : null}
      {requestState.status === "error" ? renderRequestError(requestState) : null}
      {renderComposer({ canSubmit, messageText, onMessageTextChange, onSubmit, requestState })}
    </Stack>
  );
}

// Loads detail, messages, and user-message response statuses from durable API routes.
async function loadSessionView(workspaceId: string, sessionId: string): Promise<PersonaChatSessionViewState> {
  const detail = await getPersonaChatSessionDetail(workspaceId, sessionId);
  if (isPersonaChatApiErrorState(detail)) {
    return detail;
  }
  const messages = await listPersonaChatMessages(workspaceId, sessionId);
  if (isPersonaChatApiErrorState(messages)) {
    return messages;
  }
  const roles = await listWorkspaceRolesForChat(workspaceId);
  if (isPersonaChatApiErrorState(roles)) {
    return roles;
  }
  const responseStatuses = await loadResponseStatuses(workspaceId, sessionId, messages.messages);

  return {
    status: "ready",
    detail,
    importOwnerRoles: roles.roles.filter((role) => role.profileClass === "target"),
    messages: messages.messages,
    responseStatuses
  };
}

// Loads response status for each persisted user message while keeping message rendering tolerant.
async function loadResponseStatuses(
  workspaceId: string,
  sessionId: string,
  messages: PersonaChatMessage[]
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

// Renders loading, error, or ready session read states.
function renderViewState(state: PersonaChatSessionViewState, workspaceId: string): ReactNode {
  if (state.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography sx={{ color: "text.secondary" }}>Loading chat session</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }
  if (state.status === "error") {
    return (
      <Alert severity="error">
        <Stack spacing={0.5}>
          <Typography sx={{ fontWeight: 800 }}>{state.errorCode}</Typography>
          <Typography>{state.message}</Typography>
        </Stack>
      </Alert>
    );
  }

  return (
    <Stack spacing={2}>
      {renderSessionSummary(state.detail, workspaceId)}
      {renderMessages(state.messages, state.responseStatuses, workspaceId, state.detail.session.id)}
    </Stack>
  );
}

// Renders the explicit transcript import action outside Trace Console.
function renderTranscriptImport({
  importState,
  onCancelImport,
  onConfirmImport,
  onImportOwnerRoleIdChange,
  onOpenImport,
  selectedImportOwnerRoleId,
  state,
  workspaceId
}: {
  importState: PersonaChatImportRequestState;
  onCancelImport(): void;
  onConfirmImport(): void;
  onImportOwnerRoleIdChange(roleId: string): void;
  onOpenImport(): void;
  selectedImportOwnerRoleId: string;
  state: Extract<PersonaChatSessionViewState, { status: "ready" }>;
  workspaceId: string;
}): ReactNode {
  if (state.messages.length === 0) {
    return null;
  }

  const eligibleOwnerRoles = getEligibleImportOwnerRoles(state.detail, state.importOwnerRoles);
  const selectedOwnerRole = eligibleOwnerRoles.find((role) => role.id === selectedImportOwnerRoleId);

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Memory import
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 880 }}>
            Ordinary chat does not update memory automatically. Importing this chat creates a new conversation source and can update only your
            own profile or your relationship memory.
          </Typography>
          {eligibleOwnerRoles.length === 0 ? (
            <Alert severity="warning">
              Create or select a separate target role for your own memory before importing this chat. The Persona Agent target cannot import its
              own generated replies into its profile.
            </Alert>
          ) : (
            <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1.25 }}>
              <FormControl size="small" sx={{ minWidth: { xs: "100%", sm: 280 } }}>
                <InputLabel id="chat-import-owner-label">Memory owner</InputLabel>
                <Select
                  label="Memory owner"
                  labelId="chat-import-owner-label"
                  onChange={(event: SelectChangeEvent) => onImportOwnerRoleIdChange(event.target.value)}
                  value={selectedImportOwnerRoleId}
                >
                  {eligibleOwnerRoles.map((role) => (
                    <MenuItem key={role.id} value={role.id}>
                      {role.displayName}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Button
                disabled={selectedImportOwnerRoleId.length === 0 || importState.status === "submitting"}
                onClick={onOpenImport}
                startIcon={<LibraryAddOutlinedIcon />}
                variant="contained"
              >
                Import this chat to memory
              </Button>
            </Box>
          )}
          {importState.status === "error" ? renderRequestError(importState) : null}
          {importState.status === "succeeded" ? renderImportSuccess(importState.result, workspaceId) : null}
        </Stack>
      </CardContent>
      <Dialog disablePortal fullWidth maxWidth="sm" onClose={onCancelImport} open={importState.status === "confirming"}>
        <DialogTitle>Import chat to memory?</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography>
              Ordinary chat does not update memory automatically. Importing this chat creates a new conversation source and can update only your
              own profile or your relationship memory.
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>
              Memory owner: {selectedOwnerRole?.displayName ?? "Select a target role"}
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCancelImport} variant="outlined">
            Cancel
          </Button>
          <Button disabled={selectedImportOwnerRoleId.length === 0} onClick={onConfirmImport} variant="contained">
            Confirm import
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}

// Renders the durable source/profile-build result returned by explicit import.
function renderImportSuccess(result: AgentChatTranscriptImportResult, workspaceId: string): ReactNode {
  return (
    <Alert severity="success">
      <Stack spacing={1}>
        <Typography sx={{ fontWeight: 800 }}>Chat transcript import created sourceDocumentId {result.sourceDocument.id}</Typography>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label={result.sourceDocument.sourceKind} size="small" />
          <Chip label={`Profile build ${result.profileBuild.run.id}`} size="small" />
          <Chip label={result.importPolicy} size="small" />
        </Box>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`} size="small" variant="outlined">
            Open Profile Build
          </Button>
          <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`} size="small" variant="outlined">
            Open Trace
          </Button>
        </Box>
      </Stack>
    </Alert>
  );
}

// Returns target roles that can own imported user memory for this chat session.
function getEligibleImportOwnerRoles(detail: PersonaChatSessionDetailResponse, roles: readonly WorkspaceRole[]): WorkspaceRole[] {
  return roles.filter((role) => role.profileClass === "target" && role.id !== detail.session.targetRoleId);
}

// Renders immutable session metadata and target commit context.
function renderSessionSummary(detail: PersonaChatSessionDetailResponse, workspaceId: string): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.5}>
              <Typography component="h3" variant="h3">
                {detail.targetRole.displayName}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>{detail.targetRole.note.length > 0 ? detail.targetRole.note : "No note"}</Typography>
            </Stack>
            <Chip color={detail.session.status === "active" ? "success" : "default"} label={detail.session.status} size="small" />
          </Box>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip label={`Session ${detail.session.id}`} size="small" />
            {detail.defaultCommitId === undefined ? null : <Chip label={`Commit ${detail.defaultCommitId}`} size="small" />}
            {detail.activeCommitNumber === undefined ? null : <Chip label={`Commit #${detail.activeCommitNumber}`} size="small" />}
          </Box>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/preview`} size="small" variant="outlined">
              Open Profile Preview
            </Button>
            <Button
              LinkComponent={Link}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(detail.session.id)}`}
              size="small"
              variant="outlined"
            >
              Open Trace
            </Button>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders the immutable message timeline and pending reply indicators.
function renderMessages(
  messages: PersonaChatMessage[],
  responseStatuses: Record<string, PersonaChatResponseStatus>,
  workspaceId: string,
  sessionId: string
): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={2}>
          <Typography component="h3" variant="h3">
            Messages
          </Typography>
          {messages.length === 0 ? (
            <Alert severity="info">No messages yet.</Alert>
          ) : (
            <Stack divider={<Divider flexItem />} spacing={1.5}>
              {messages.map((message) => renderMessage(message, responseStatuses[message.id], workspaceId, sessionId))}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders one chat message with sender and durable response status.
function renderMessage(
  message: PersonaChatMessage,
  responseStatus: PersonaChatResponseStatus | undefined,
  workspaceId: string,
  sessionId: string
): ReactNode {
  const isUserMessage = message.sender === "user";

  return (
    <Stack key={message.id} spacing={0.75}>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Typography sx={{ fontWeight: 800 }}>{isUserMessage ? "You" : "Persona Agent"}</Typography>
        <Chip label={message.createdAt} size="small" />
        {message.replyStatus === undefined ? null : <Chip color="success" label={message.replyStatus} size="small" />}
      </Box>
      <Typography sx={{ whiteSpace: "pre-wrap" }}>{message.text}</Typography>
      {isUserMessage && responseStatus !== undefined ? renderResponseStatus(responseStatus, workspaceId, sessionId) : null}
    </Stack>
  );
}

// Renders the durable reply-generation status for a user message.
function renderResponseStatus(responseStatus: PersonaChatResponseStatus, workspaceId: string, sessionId: string): ReactNode {
  if (responseStatus.status === "completed") {
    return (
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip color="success" label="Persona Agent reply completed" size="small" />
        {responseStatus.traceId === undefined ? null : (
          <Button
            LinkComponent={Link}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}/${encodeURIComponent(responseStatus.userMessageId)}`}
            size="small"
            variant="outlined"
          >
            Open Trace
          </Button>
        )}
      </Box>
    );
  }
  if (responseStatus.status === "failed") {
    return <Chip color="error" label="Persona Agent reply failed" size="small" sx={{ alignSelf: "flex-start" }} />;
  }

  return <Chip color="warning" label="Persona Agent reply pending" size="small" sx={{ alignSelf: "flex-start" }} />;
}

// Renders the user message composer.
function renderComposer({
  canSubmit,
  messageText,
  onMessageTextChange,
  onSubmit,
  requestState
}: {
  canSubmit: boolean;
  messageText: string;
  onMessageTextChange(messageText: string): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  requestState: PersonaChatSessionRequestState;
}): ReactNode {
  return (
    <Card component="form" onSubmit={onSubmit}>
      <CardContent>
        <Stack spacing={1.5}>
          <TextField
            disabled={requestState.status === "submitting"}
            fullWidth
            label="Message"
            minRows={3}
            multiline
            onChange={(event) => onMessageTextChange(event.target.value)}
            placeholder="Ask or say something to this Persona Agent"
            value={messageText}
          />
          <Button disabled={!canSubmit} endIcon={<SendOutlinedIcon />} sx={{ alignSelf: "flex-start" }} type="submit" variant="contained">
            {requestState.status === "submitting" ? "Sending" : "Send message"}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders a message-send API error without hiding persisted page content.
function renderRequestError(requestState: PersonaChatApiErrorState): ReactNode {
  return (
    <Alert severity="error">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{requestState.errorCode}</Typography>
        <Typography>{requestState.message}</Typography>
      </Stack>
    </Alert>
  );
}

// Narrows Persona Chat client results to the shared error branch.
function isPersonaChatApiErrorState(result: unknown): result is PersonaChatApiErrorState {
  return typeof result === "object" && result !== null && "status" in result && (result as { status?: unknown }).status === "error";
}
