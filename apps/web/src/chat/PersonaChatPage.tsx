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
  ProfilePreviewResponse,
  ProfilePreviewTargetRole,
  StartPersonaChatSessionResponse
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import { loadProfilePreview, type ProfilePreviewApiErrorState, type ProfilePreviewViewState } from "../profile/profile-preview-client";
import {
  startPersonaChatSession,
  type PersonaChatApiErrorState,
  type StartPersonaChatSessionResult
} from "./persona-chat-client";

interface PersonaChatPageProps {
  workspaceId: string;
}

interface PersonaChatContentProps {
  onStartSession(targetRole: ProfilePreviewTargetRole): void;
  sessionState: PersonaChatSessionMutationState;
  state: ProfilePreviewViewState;
  workspaceId: string;
}

type PersonaChatSessionMutationState =
  | { status: "idle" }
  | { status: "starting"; targetRoleId: string }
  | { status: "started"; result: StartPersonaChatSessionResponse }
  | PersonaChatApiErrorState;

// Renders the stateful Persona Chat entry page inside the workspace shell.
export function PersonaChatPage({ workspaceId }: PersonaChatPageProps): ReactNode {
  const [viewState, setViewState] = useState<ProfilePreviewViewState>({ status: "loading" });
  const [sessionState, setSessionState] = useState<PersonaChatSessionMutationState>({ status: "idle" });

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    void loadProfilePreview(workspaceId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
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
        sessionState={sessionState}
        state={viewState}
        workspaceId={workspaceId}
      />
    </AppShell>
  );
}

// Renders Persona Chat target availability and session start states.
export function PersonaChatContent({ onStartSession, sessionState, state, workspaceId }: PersonaChatContentProps): ReactNode {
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
          <Typography>
            {result.session.id} · {result.targetRole.displayName} · commit {result.activeCommitId}
          </Typography>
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
              <Chip label={`Commit #${targetRole.activeCommitNumber ?? "active"}`} size="small" />
              <Chip label={targetRole.activeCommitId} size="small" />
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

// Narrows a Persona Chat session result to the client error branch.
function isPersonaChatApiErrorState(result: StartPersonaChatSessionResult): result is PersonaChatApiErrorState {
  return "status" in result && result.status === "error";
}
