// Client-rendered Persona Chat entry page backed by active PersonaDocument availability.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type {
  PersonaChatSession,
  ProfilePreviewResponse,
  ProfilePreviewTargetRole,
  StartPersonaChatSessionResponse
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import { loadProfilePreview, type ProfilePreviewApiErrorState, type ProfilePreviewViewState } from "../profile/profile-preview-client";
import {
  listPersonaChatSessions,
  startPersonaChatSession,
  type ListPersonaChatSessionsResult,
  type PersonaChatApiErrorState,
  type StartPersonaChatSessionResult
} from "./persona-chat-client";

interface PersonaChatPageProps {
  workspaceId: string;
}

interface PersonaChatContentProps {
  onStartSession(targetRole: ProfilePreviewTargetRole): void;
  sessionListState: PersonaChatSessionListViewState;
  sessionState: PersonaChatSessionMutationState;
  state: ProfilePreviewViewState;
  workspaceId: string;
}

type PersonaChatSessionMutationState =
  | { status: "idle" }
  | { status: "starting"; targetRoleId: string }
  | { status: "started"; result: StartPersonaChatSessionResponse }
  | PersonaChatApiErrorState;

type PersonaChatSessionListViewState =
  | { status: "loading" }
  | { status: "ready"; sessions: PersonaChatSession[] }
  | PersonaChatApiErrorState;

// Renders the stateful Persona Chat entry page inside the workspace shell.
export function PersonaChatPage({ workspaceId }: PersonaChatPageProps): ReactNode {
  const [viewState, setViewState] = useState<ProfilePreviewViewState>({ status: "loading" });
  const [sessionListState, setSessionListState] = useState<PersonaChatSessionListViewState>({ status: "loading" });
  const [sessionState, setSessionState] = useState<PersonaChatSessionMutationState>({ status: "idle" });

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    setSessionListState({ status: "loading" });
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

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // Starts a durable session for the selected active target role.
  async function handleStartSession(targetRole: ProfilePreviewTargetRole): Promise<void> {
    if (targetRole.activeCommitId === undefined) {
      setSessionState({
        status: "error",
        errorCode: "PERSONA_CHAT_TARGET_NOT_READY",
        message: "Target role has no active PersonaDocument."
      });
      return;
    }

    setSessionState({ status: "starting", targetRoleId: targetRole.id });
    const result: StartPersonaChatSessionResult = await startPersonaChatSession(workspaceId, {
      targetRoleId: targetRole.id,
      defaultCommitId: targetRole.activeCommitId
    });
    if (isPersonaChatApiErrorState(result)) {
      setSessionState(result);
      return;
    }

    setSessionState({ status: "started", result });
  }

  return (
    <AppShell activeRoute="chat" workspaceId={workspaceId}>
      <PersonaChatContent
        onStartSession={(targetRole) => {
          void handleStartSession(targetRole);
        }}
        sessionListState={sessionListState}
        sessionState={sessionState}
        state={viewState}
        workspaceId={workspaceId}
      />
    </AppShell>
  );
}

// Loads persisted chat sessions for the landing history panel.
async function loadPersonaChatSessionList(workspaceId: string): Promise<PersonaChatSessionListViewState> {
  const result: ListPersonaChatSessionsResult = await listPersonaChatSessions(workspaceId);
  if (isPersonaChatApiErrorState(result)) {
    return result;
  }

  return { status: "ready", sessions: result.sessions };
}

// Renders Persona Chat target availability and session start states.
export function PersonaChatContent({
  onStartSession,
  sessionListState,
  sessionState,
  state,
  workspaceId
}: PersonaChatContentProps): ReactNode {
  return (
    <Stack spacing={3}>
      <Stack spacing={0.75}>
        <Typography component="h2" variant="h1">
          Persona Chat
        </Typography>
        <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
          Start from a target role that already has an active PersonaDocument.
        </Typography>
      </Stack>

      {renderSessionState(sessionState, workspaceId)}
      {renderProfileState(state, sessionState, onStartSession, workspaceId)}
      {renderSessionHistory(sessionListState, state, workspaceId)}
    </Stack>
  );
}

// Renders the latest session mutation result or error.
function renderSessionState(sessionState: PersonaChatSessionMutationState, workspaceId: string): ReactNode {
  if (sessionState.status === "idle" || sessionState.status === "starting") {
    return null;
  }
  if (sessionState.status === "started") {
    const { result } = sessionState;

    return (
      <Alert severity="success">
        <Stack spacing={0.5}>
          <Typography sx={{ fontWeight: 800 }}>Session ready</Typography>
          <Typography>{result.targetRole.displayName} is ready for chat.</Typography>
          <Chip
            color="success"
            label={
              result.targetRole.activeCommitNumber === undefined
                ? "Active profile selected"
                : `Active version #${result.targetRole.activeCommitNumber}`
            }
            size="small"
            sx={{ alignSelf: "flex-start" }}
          />
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Button
              LinkComponent={Link}
              endIcon={<ArrowForwardIcon />}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/chat/${encodeURIComponent(result.session.id)}`}
              size="small"
              variant="contained"
            >
              Open Chat
            </Button>
            <Button
              LinkComponent={Link}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
              size="small"
              variant="outlined"
            >
              Open Trace
            </Button>
          </Box>
        </Stack>
      </Alert>
    );
  }

  return (
    <Alert severity="error">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{sessionState.errorCode}</Typography>
        <Typography>{sessionState.message}</Typography>
      </Stack>
    </Alert>
  );
}

// Renders profile preview loading, error, empty, or target list states.
function renderProfileState(
  state: ProfilePreviewViewState,
  sessionState: PersonaChatSessionMutationState,
  onStartSession: (targetRole: ProfilePreviewTargetRole) => void,
  workspaceId: string
): ReactNode {
  if (state.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography sx={{ color: "text.secondary" }}>Loading Persona targets</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }
  if (state.status === "error") {
    return renderErrorState(state);
  }

  return renderReadyState(state.preview, sessionState, onStartSession, workspaceId);
}

// Renders durable Persona Chat session history from the Product API.
function renderSessionHistory(
  sessionListState: PersonaChatSessionListViewState,
  profileState: ProfilePreviewViewState,
  workspaceId: string
): ReactNode {
  if (sessionListState.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography sx={{ color: "text.secondary" }}>Loading session history</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }
  if (sessionListState.status === "error") {
    return (
      <Alert severity="warning">
        <Stack spacing={0.5}>
          <Typography sx={{ fontWeight: 800 }}>Session history unavailable</Typography>
          <Typography>{sessionListState.message}</Typography>
        </Stack>
      </Alert>
    );
  }

  const roleNames =
    profileState.status === "ready" ? Object.fromEntries(profileState.preview.targetRoles.map((role) => [role.id, role.displayName])) : {};

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Stack spacing={0.5}>
            <Typography component="h3" variant="h2">
              Session history
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>Persisted Persona Chat sessions for this workspace.</Typography>
          </Stack>
          {sessionListState.sessions.length === 0 ? (
            <Alert severity="info">No chat sessions recorded yet.</Alert>
          ) : (
            <Stack spacing={1.25}>
              {sessionListState.sessions.map((session) => renderSessionHistoryRow(session, roleNames, workspaceId))}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders one persisted chat session without exposing commit ids as display text.
function renderSessionHistoryRow(session: PersonaChatSession, roleNames: Record<string, string>, workspaceId: string): ReactNode {
  const targetName = roleNames[session.targetRoleId] ?? "Selected target";

  return (
    <Box
      key={session.id}
      sx={{
        alignItems: { xs: "flex-start", md: "center" },
        borderTop: 1,
        borderColor: "divider",
        display: "flex",
        flexDirection: { xs: "column", md: "row" },
        gap: 1,
        justifyContent: "space-between",
        pt: 1.25
      }}
    >
      <Stack spacing={0.4}>
        <Typography sx={{ fontWeight: 900 }}>{session.title ?? `Session with ${targetName}`}</Typography>
        <Typography sx={{ color: "text.secondary" }}>{targetName} · updated {formatIsoDateTime(session.updatedAt)}</Typography>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Chip color={session.status === "active" ? "success" : "default"} label={session.status} size="small" />
        <Button
          LinkComponent={Link}
          href={`/workspaces/${encodeURIComponent(workspaceId)}/chat/${encodeURIComponent(session.id)}`}
          size="small"
          variant="outlined"
        >
          Open session
        </Button>
      </Stack>
    </Box>
  );
}

// Renders a profile read error state.
function renderErrorState(state: ProfilePreviewApiErrorState): ReactNode {
  return (
    <Alert severity="error">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{state.errorCode}</Typography>
        <Typography>{state.message}</Typography>
      </Stack>
    </Alert>
  );
}

// Renders target roles and their active PersonaDocument availability.
function renderReadyState(
  preview: ProfilePreviewResponse,
  sessionState: PersonaChatSessionMutationState,
  onStartSession: (targetRole: ProfilePreviewTargetRole) => void,
  workspaceId: string
): ReactNode {
  if (preview.targetRoles.length === 0) {
    return (
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Alert severity="info">No target Persona Agents are available for this workspace.</Alert>
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
              <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/roles`} variant="outlined">
                Open Roles
              </Button>
              <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`} variant="contained">
                Open Profile Build
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return (
    <Grid container spacing={2}>
      {preview.targetRoles.map((targetRole) => (
        <Grid key={targetRole.id} size={{ xs: 12, md: 6 }}>
          {renderTargetRoleCard(targetRole, sessionState, onStartSession, workspaceId)}
        </Grid>
      ))}
    </Grid>
  );
}

// Renders one target role card with session-start affordance when active profile exists.
function renderTargetRoleCard(
  targetRole: ProfilePreviewTargetRole,
  sessionState: PersonaChatSessionMutationState,
  onStartSession: (targetRole: ProfilePreviewTargetRole) => void,
  workspaceId: string
): ReactNode {
  const isStarting = sessionState.status === "starting" && sessionState.targetRoleId === targetRole.id;
  const isAvailable = targetRole.hasActivePersonaDocument && targetRole.activeCommitId !== undefined;

  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
            <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1 }}>
              <ChatBubbleOutlineOutlinedIcon color={isAvailable ? "primary" : "disabled"} fontSize="small" />
              <Typography component="h3" variant="h3">
                {targetRole.displayName}
              </Typography>
            </Box>
            <Chip color={isAvailable ? "success" : "default"} label={isAvailable ? "active profile" : "no profile"} size="small" />
          </Box>
          <Typography sx={{ color: "text.secondary" }}>{targetRole.note.length > 0 ? targetRole.note : "No note"}</Typography>
          {isAvailable ? (
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
              <Chip label={targetRole.activeCommitNumber === undefined ? "Active profile" : `Active version #${targetRole.activeCommitNumber}`} size="small" />
              {targetRole.activeCommitCreatedAt === undefined ? null : (
                <Chip label={`Updated ${formatIsoDateTime(targetRole.activeCommitCreatedAt)}`} size="small" />
              )}
            </Box>
          ) : (
            <Alert severity="info">Build a target PersonaDocument before starting chat.</Alert>
          )}
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Button
              disabled={!isAvailable || isStarting}
              endIcon={<ArrowForwardIcon />}
              onClick={() => onStartSession(targetRole)}
              variant="contained"
            >
              {isStarting ? "Starting" : "Start session"}
            </Button>
            {!isAvailable ? (
              <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/profile/build`} variant="outlined">
                Open Profile Build
              </Button>
            ) : null}
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Narrows Persona Chat client results to the shared client error branch.
function isPersonaChatApiErrorState(result: unknown): result is PersonaChatApiErrorState {
  return typeof result === "object" && result !== null && "status" in result && (result as { status?: unknown }).status === "error";
}

// Formats an ISO datetime deterministically for dense chat metadata.
function formatIsoDateTime(value: string): string {
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}
