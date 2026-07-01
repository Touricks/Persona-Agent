// Client-rendered durable Persona Chat session detail page with trace-backed status proof.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import LibraryAddOutlinedIcon from "@mui/icons-material/LibraryAddOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import {
  Alert,
  AlertTitle,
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
  Grid,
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
import { getTraceConsoleChatSessionDetail, type TraceConsoleChatDetailState } from "../trace/trace-console-client";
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
  disablePortalForServerRender?: boolean;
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
      traceState: TraceConsoleChatDetailState;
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

  useEffect(() => {
    if (viewState.status !== "ready" || !hasPendingResponseStatus(viewState.responseStatuses)) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      void loadSessionView(workspaceId, sessionId).then(setViewState);
    }, 3000);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [sessionId, viewState, workspaceId]);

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
  disablePortalForServerRender = false,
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
              Persona Chat
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
              Ask the selected simulated Persona Agent. Product API state owns sessions, messages, reply status, and memory import.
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
      </Stack>

      {renderViewState({
        canSubmit,
        disablePortalForServerRender,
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
        state,
        workspaceId
      })}
    </Stack>
  );
}

// Loads detail, messages, response statuses, roles, and trace proof from durable API routes.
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
  const traceState = await getTraceConsoleChatSessionDetail(workspaceId, sessionId);

  return {
    status: "ready",
    detail,
    importOwnerRoles: roles.roles.filter((role) => role.profileClass === "target"),
    messages: messages.messages,
    responseStatuses,
    traceState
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

// Renders loading, error, or ready split-panel session read states.
function renderViewState({
  canSubmit,
  disablePortalForServerRender,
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
  state,
  workspaceId
}: {
  canSubmit: boolean;
  disablePortalForServerRender: boolean;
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
  state: PersonaChatSessionViewState;
  workspaceId: string;
}): ReactNode {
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
    <Grid container spacing={2.5}>
      <Grid size={{ xs: 12, lg: 8 }}>
        <Stack spacing={2}>
          {renderSessionSummary(state.detail, workspaceId)}
          {renderMessages(state.messages, state.responseStatuses, workspaceId, state.detail.session.id)}
          {requestState.status === "error" ? renderRequestError(requestState) : null}
          {renderComposer({ canSubmit, messageText, onMessageTextChange, onSubmit, requestState })}
        </Stack>
      </Grid>
      <Grid size={{ xs: 12, lg: 4 }}>
        <Stack spacing={2}>
          {renderMemoryContext(state, workspaceId)}
          {renderTranscriptImport({
            disablePortalForServerRender,
            importState,
            onCancelImport,
            onConfirmImport,
            onImportOwnerRoleIdChange,
            onOpenImport,
            selectedImportOwnerRoleId,
            state,
            workspaceId
          })}
        </Stack>
      </Grid>
    </Grid>
  );
}

// Renders immutable session metadata and target commit context without raw ids.
function renderSessionSummary(detail: PersonaChatSessionDetailResponse, workspaceId: string): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.5}>
              <Typography component="h3" variant="h2">
                {detail.targetRole.displayName}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                {detail.targetRole.note.length > 0 ? detail.targetRole.note : "Selected simulated target for this Persona Chat session."}
              </Typography>
            </Stack>
            <Chip color={detail.session.status === "active" ? "success" : "default"} label={detail.session.status} size="small" />
          </Box>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip
              label={detail.activeCommitNumber === undefined ? "Active profile selected" : `Active version #${detail.activeCommitNumber}`}
              size="small"
            />
            {detail.activeCommitCreatedAt === undefined ? null : (
              <Chip label={`Profile updated ${formatIsoDateTime(detail.activeCommitCreatedAt)}`} size="small" />
            )}
            <Chip label={`Session updated ${formatIsoDateTime(detail.session.updatedAt)}`} size="small" />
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

// Renders memory context and reply-status proof from read-only trace data.
function renderMemoryContext(state: Extract<PersonaChatSessionViewState, { status: "ready" }>, workspaceId: string): ReactNode {
  const traceState = state.traceState;

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Stack spacing={0.4}>
            <Typography component="h3" variant="h3">
              Memory context
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>
              The backend worker selects ProfileBlock context and records reply-status proof before saving a Persona Agent reply.
            </Typography>
          </Stack>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip label={state.detail.targetRole.displayName} size="small" />
            <Chip
              label={state.detail.activeCommitNumber === undefined ? "Active profile" : `Active version #${state.detail.activeCommitNumber}`}
              size="small"
            />
          </Box>
          {traceState.status === "ready"
            ? renderTraceProof(traceState, workspaceId, state.detail.session.id)
            : renderTraceUnavailable("Reply status proof appears after the Persona Agent response is saved.")}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders compact status-proof chips without exposing ProfileBlock or commit ids.
function renderTraceProof(traceState: Extract<TraceConsoleChatDetailState, { status: "ready" }>, workspaceId: string, sessionId: string): ReactNode {
  const traceData = traceState.data;
  const profileBlockCount = new Set(traceData.traces.flatMap((trace) => trace.usedProfileBlockIds)).size;
  const profileReadCount = traceData.toolCalls.filter((toolCall) => toolCall.toolKind === "profile_read").length;
  const proof = deriveStatusProof(traceData);

  if (traceData.traces.length === 0 && proof.statusToolOutput === undefined) {
    return renderTraceUnavailable("Reply status proof appears after the Persona Agent response is saved.");
  }

  return (
    <Stack spacing={1.2}>
      <Typography sx={{ fontWeight: 900 }}>Reply status proof</Typography>
      <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip
          color={proof.statusBeforeFinal ? "success" : "warning"}
          icon={proof.statusBeforeFinal ? <CheckCircleIcon /> : <WarningAmberOutlinedIcon />}
          label={proof.statusBeforeFinal ? "Status before final response" : "Status order incomplete"}
          size="small"
        />
        <Chip
          color={proof.statusesMatch ? "success" : "warning"}
          icon={proof.statusesMatch ? <CheckCircleIcon /> : <WarningAmberOutlinedIcon />}
          label={proof.statusesMatch ? "Saved replyStatus matches tool output" : "Saved replyStatus needs review"}
          size="small"
        />
        <Chip label={`${profileBlockCount} ProfileBlock used`} size="small" />
        <Chip label={`${profileReadCount} profile read tool calls`} size="small" />
      </Box>
      <Typography sx={{ color: "text.secondary" }}>
        Backend saved status: {replyStatusLabel(proof.savedReplyStatus ?? proof.traceReplyStatus ?? proof.statusToolOutput)}
      </Typography>
      <Button
        LinkComponent={Link}
        href={`/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(sessionId)}`}
        size="small"
        sx={{ alignSelf: "flex-start" }}
        variant="outlined"
      >
        Open Trace
      </Button>
    </Stack>
  );
}

// Renders the unavailable trace state used before a saved Persona Agent reply exists.
function renderTraceUnavailable(message: string): ReactNode {
  return (
    <Alert severity="info">
      <AlertTitle>Reply status proof</AlertTitle>
      {message}
    </Alert>
  );
}

// Derives reply-status order and equality proof from Trace Console rows.
function deriveStatusProof(data: Extract<TraceConsoleChatDetailState, { status: "ready" }>["data"]): {
  savedReplyStatus?: PersonaChatMessage["replyStatus"];
  statusBeforeFinal: boolean;
  statusToolOutput?: PersonaChatMessage["replyStatus"];
  statusesMatch: boolean;
  traceReplyStatus?: PersonaChatMessage["replyStatus"];
} {
  const statusToolIndex = data.toolCalls.findIndex((toolCall) => toolCall.toolName === "assess_persona_reply_status");
  const finalToolIndex = data.toolCalls.findIndex((toolCall) => toolCall.toolName === "persona.reply.generate.v1" || toolCall.toolKind === "trace");
  const statusTool = statusToolIndex === -1 ? undefined : data.toolCalls[statusToolIndex];
  const statusToolOutput = parseReplyStatus(statusTool?.outputSummary.status);
  const traceReplyStatus = data.traces[0]?.replyStatus;
  const savedReplyStatus = data.messages.find((message) => message.sender === "persona_agent" && message.replyStatus !== undefined)?.replyStatus;
  const statusesMatch =
    statusToolOutput !== undefined &&
    traceReplyStatus !== undefined &&
    savedReplyStatus !== undefined &&
    statusToolOutput === traceReplyStatus &&
    statusToolOutput === savedReplyStatus;

  return {
    savedReplyStatus,
    statusBeforeFinal: statusToolIndex !== -1 && finalToolIndex !== -1 && statusToolIndex < finalToolIndex && data.replyStatusAudit.statusToolCallSeenBeforePersonaMessage,
    statusToolOutput,
    statusesMatch,
    traceReplyStatus
  };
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
          <Typography component="h3" variant="h2">
            Thread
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
        <Chip label={formatIsoDateTime(message.createdAt)} size="small" />
        {message.replyStatus === undefined ? null : (
          <Chip color={replyStatusColor(message.replyStatus)} label={replyStatusLabel(message.replyStatus)} size="small" />
        )}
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
    return (
      <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
        <Chip color="error" label="Persona Agent reply failed" size="small" />
        <Typography sx={{ color: "text.secondary" }}>
          Retry is handled by the Product API worker queue; inspect Trace before sending a new message.
        </Typography>
      </Stack>
    );
  }

  return <Chip color="warning" label="Persona Agent reply pending" size="small" sx={{ alignSelf: "flex-start" }} />;
}

// Renders the explicit transcript import action outside Trace Console.
function renderTranscriptImport({
  disablePortalForServerRender,
  importState,
  onCancelImport,
  onConfirmImport,
  onImportOwnerRoleIdChange,
  onOpenImport,
  selectedImportOwnerRoleId,
  state,
  workspaceId
}: {
  disablePortalForServerRender: boolean;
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
          <Stack spacing={0.75}>
            <Typography sx={{ color: "text.secondary" }}>Ordinary chat does not update memory automatically.</Typography>
            <Typography sx={{ color: "text.secondary" }}>
              Imported user messages may update the selected user-owned profile and user-owned RelationshipMemory.
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>
              Persona Agent messages are context only and cannot update the simulated target profile.
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>Import enters the source and Profile Build workflow.</Typography>
          </Stack>
          {eligibleOwnerRoles.length === 0 ? (
            <Alert severity="warning">
              Create or select a separate user-owned target role before importing this chat. The simulated Persona Agent target cannot import its
              own generated replies into its profile.
            </Alert>
          ) : (
            <Stack spacing={1}>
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
            </Stack>
          )}
          {importState.status === "submitting" ? (
            <Alert severity="info">Creating chat transcript source and queued Profile Build through the Product API.</Alert>
          ) : null}
          {importState.status === "error" ? renderRequestError(importState) : null}
          {importState.status === "succeeded" ? renderImportSuccess(importState.result, workspaceId) : null}
        </Stack>
      </CardContent>
      <Dialog
        disablePortal={disablePortalForServerRender}
        fullWidth
        maxWidth="sm"
        onClose={onCancelImport}
        open={importState.status === "confirming"}
      >
        <DialogTitle>Import chat to memory?</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Typography>Ordinary chat does not update memory automatically.</Typography>
            <Typography>Imported user messages may update the selected user-owned profile and user-owned RelationshipMemory.</Typography>
            <Typography>Persona Agent messages are context only and cannot update the simulated target profile.</Typography>
            <Typography>Import enters the source and Profile Build workflow.</Typography>
            <Typography sx={{ color: "text.secondary" }}>Memory owner: {selectedOwnerRole?.displayName ?? "Select a target role"}</Typography>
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
        <Typography sx={{ fontWeight: 800 }}>Chat transcript source created</Typography>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label={result.sourceDocument.sourceKind} size="small" />
          <Chip label="Queued Profile Build" size="small" />
          <Chip label={`${result.canonicalMessageCount} transcript messages`} size="small" />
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
            helperText="This is the only free-text product input in Persona Chat. Ordinary chat does not update long-term memory."
            id="persona-chat-message"
            label="Message"
            minRows={3}
            multiline
            onChange={(event) => onMessageTextChange(event.target.value)}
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

// Returns target roles that can own imported user memory for this chat session.
function getEligibleImportOwnerRoles(detail: PersonaChatSessionDetailResponse, roles: readonly WorkspaceRole[]): WorkspaceRole[] {
  return roles.filter((role) => role.profileClass === "target" && role.id !== detail.session.targetRoleId);
}

// Renders a message-send or import API error without hiding persisted page content.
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

// Returns true when any user message is still waiting for backend reply generation.
function hasPendingResponseStatus(responseStatuses: Record<string, PersonaChatResponseStatus>): boolean {
  return Object.values(responseStatuses).some((responseStatus) => responseStatus.status === "pending");
}

// Converts API reply status values into compact display labels.
function replyStatusLabel(status: PersonaChatMessage["replyStatus"] | undefined): string {
  if (status === undefined) {
    return "not recorded";
  }

  return status.replace(/_/g, " ");
}

// Maps reply status values to MUI chip colors.
function replyStatusColor(status: PersonaChatMessage["replyStatus"]): "success" | "warning" | "info" {
  if (status === "answered") {
    return "success";
  }
  if (status === "needs_clarification") {
    return "warning";
  }

  return "info";
}

// Parses an unknown trace summary field into a reply status when possible.
function parseReplyStatus(value: unknown): PersonaChatMessage["replyStatus"] | undefined {
  return value === "answered" || value === "needs_clarification" || value === "insufficient_profile" ? value : undefined;
}

// Formats an ISO datetime deterministically for dense chat metadata.
function formatIsoDateTime(value: string): string {
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

// Narrows Persona Chat client results to the shared error branch.
function isPersonaChatApiErrorState(result: unknown): result is PersonaChatApiErrorState {
  return typeof result === "object" && result !== null && "status" in result && (result as { status?: unknown }).status === "error";
}
