// Client-rendered durable Persona Chat session detail page with persisted messages.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type {
  PersonaChatMessage,
  PersonaChatResponseStatus,
  PersonaChatSessionDetailResponse
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import {
  getPersonaChatResponseStatus,
  getPersonaChatSessionDetail,
  listPersonaChatMessages,
  sendPersonaChatMessage,
  type PersonaChatApiErrorState
} from "./persona-chat-client";

interface PersonaChatSessionPageProps {
  sessionId: string;
  workspaceId: string;
}

interface PersonaChatSessionContentProps {
  messageText: string;
  onMessageTextChange(messageText: string): void;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  requestState: PersonaChatSessionRequestState;
  sessionId: string;
  state: PersonaChatSessionViewState;
  workspaceId: string;
}

type PersonaChatSessionViewState =
  | { status: "loading" }
  | { status: "ready"; detail: PersonaChatSessionDetailResponse; messages: PersonaChatMessage[]; responseStatuses: Record<string, PersonaChatResponseStatus> }
  | PersonaChatApiErrorState;

type PersonaChatSessionRequestState = { status: "idle" } | { status: "submitting" } | PersonaChatApiErrorState;

// Renders the stateful Persona Chat session detail page inside the workspace shell.
export function PersonaChatSessionPage({ sessionId, workspaceId }: PersonaChatSessionPageProps): ReactNode {
  const [viewState, setViewState] = useState<PersonaChatSessionViewState>({ status: "loading" });
  const [requestState, setRequestState] = useState<PersonaChatSessionRequestState>({ status: "idle" });
  const [messageText, setMessageText] = useState("");

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    void loadSessionView(workspaceId, sessionId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [sessionId, workspaceId]);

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

  return (
    <AppShell activeRoute="chat" workspaceId={workspaceId}>
      <PersonaChatSessionContent
        messageText={messageText}
        onMessageTextChange={setMessageText}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        requestState={requestState}
        sessionId={sessionId}
        state={viewState}
        workspaceId={workspaceId}
      />
    </AppShell>
  );
}

// Renders the session detail content states.
export function PersonaChatSessionContent({
  messageText,
  onMessageTextChange,
  onSubmit,
  requestState,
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
  const responseStatuses = await loadResponseStatuses(workspaceId, sessionId, messages.messages);

  return {
    status: "ready",
    detail,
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
