// Client-rendered workspace Profile Build page backed by Product API read models.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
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
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  SourceBindingSummary,
  StartProfileBuildResponse,
  WorkspaceRole
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import {
  buildDefaultProfileBuildRequest,
  loadProfileBuildView,
  selectProcessedSources,
  selectRolesByProfileClass,
  startProfileBuild,
  type ProfileBuildApiErrorState,
  type ProfileBuildReadyState,
  type StartProfileBuildResult,
  type ProfileBuildViewState
} from "./profile-build-client";

interface ProfileBuildPageProps {
  workspaceId: string;
}

interface ProfileBuildContentProps {
  isStarting: boolean;
  onStartBuild(): void;
  startResult: StartProfileBuildResponse | undefined;
  state: ProfileBuildViewState;
}

type ProfileBuildMutationKind = "idle" | "starting";

// Renders the stateful Profile Build page inside the workspace shell.
export function ProfileBuildPage({ workspaceId }: ProfileBuildPageProps): ReactNode {
  const [viewState, setViewState] = useState<ProfileBuildViewState>({ status: "loading" });
  const [mutationKind, setMutationKind] = useState<ProfileBuildMutationKind>("idle");
  const [actionError, setActionError] = useState<ProfileBuildApiErrorState>();
  const [startResult, setStartResult] = useState<StartProfileBuildResponse>();

  useEffect(() => {
    let cancelled = false;
    setViewState({ status: "loading" });
    void loadProfileBuildView(workspaceId).then((nextState) => {
      if (!cancelled) {
        setViewState(nextState);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // Starts a queued Profile Build using processed sources and target/context roles.
  async function handleStartBuild(): Promise<void> {
    if (viewState.status !== "ready") {
      return;
    }

    const request = buildDefaultProfileBuildRequest(viewState.sources, viewState.roles);
    if (request === undefined) {
      return;
    }

    setMutationKind("starting");
    setActionError(undefined);
    const result = await startProfileBuild(workspaceId, request);
    if (isProfileBuildApiErrorState(result)) {
      setActionError(result);
      setMutationKind("idle");
      return;
    }

    setStartResult(result);
    setMutationKind("idle");
  }

  return (
    <AppShell activeRoute="profile" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Profile Build
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Build target Persona Profiles from processed source history.
          </Typography>
        </Stack>

        {actionError === undefined ? null : (
          <Alert severity="error">
            <Typography component="p" sx={{ fontWeight: 800 }}>
              {actionError.errorCode}
            </Typography>
            <Typography component="p">{actionError.message}</Typography>
          </Alert>
        )}

        <ProfileBuildContent
          isStarting={mutationKind === "starting"}
          onStartBuild={() => {
            void handleStartBuild();
          }}
          startResult={startResult}
          state={viewState}
        />
      </Stack>
    </AppShell>
  );
}

// Narrows Profile Build client results to typed API error states.
function isProfileBuildApiErrorState(result: StartProfileBuildResult): result is ProfileBuildApiErrorState {
  return "status" in result && result.status === "error";
}

// Renders loading, error, empty, and data-ready Profile Build states.
export function ProfileBuildContent({ state, startResult, isStarting, onStartBuild }: ProfileBuildContentProps): ReactNode {
  if (state.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography>Loading profile build scope</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (state.status === "error") {
    return (
      <Alert severity="error">
        <Typography component="p" sx={{ fontWeight: 800 }}>
          {state.errorCode}
        </Typography>
        <Typography component="p">{state.message}</Typography>
      </Alert>
    );
  }

  return (
    <ProfileBuildReadyContent
      isStarting={isStarting}
      onStartBuild={onStartBuild}
      startResult={startResult}
      state={state}
    />
  );
}

// Renders source, role, and queued-run sections for a ready build scope.
function ProfileBuildReadyContent({
  state,
  startResult,
  isStarting,
  onStartBuild
}: {
  isStarting: boolean;
  onStartBuild(): void;
  startResult: StartProfileBuildResponse | undefined;
  state: ProfileBuildReadyState;
}): ReactNode {
  const processedSources = useMemo(() => selectProcessedSources(state.sources), [state.sources]);
  const targetRoles = useMemo(() => selectRolesByProfileClass(state.roles, "target"), [state.roles]);
  const contextRoles = useMemo(() => selectRolesByProfileClass(state.roles, "context"), [state.roles]);
  const canStart = buildDefaultProfileBuildRequest(state.sources, state.roles) !== undefined;

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, lg: 7 }}>
        <ProfileBuildScopeCard
          contextRoles={contextRoles}
          processedSources={processedSources}
          targetRoles={targetRoles}
        />
      </Grid>
      <Grid size={{ xs: 12, lg: 5 }}>
        <ProfileBuildActionCard
          canStart={canStart}
          isStarting={isStarting}
          onStartBuild={onStartBuild}
          startResult={startResult}
        />
      </Grid>
    </Grid>
  );
}

// Renders the backend-owned source and role scope that will enter the build request.
function ProfileBuildScopeCard({
  processedSources,
  targetRoles,
  contextRoles
}: {
  contextRoles: WorkspaceRole[];
  processedSources: SourceBindingSummary[];
  targetRoles: WorkspaceRole[];
}): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={2}>
          <Typography component="h3" variant="h3">
            Build scope
          </Typography>

          <ScopeSection
            emptyLabel="Process a source in Role Registry before starting Profile Build."
            items={processedSources}
            renderItem={(source) => (
              <SourceScopeItem key={source.sourceDocumentId} source={source} />
            )}
            title="Processed sources"
          />

          <ScopeSection
            emptyLabel="Create or bind one target person before starting Profile Build."
            items={targetRoles}
            renderItem={(role) => (
              <RoleScopeItem key={role.id} role={role} />
            )}
            title="Target people"
          />

          <ScopeSection
            emptyLabel="No context people selected for this workspace."
            items={contextRoles}
            renderItem={(role) => (
              <RoleScopeItem key={role.id} role={role} />
            )}
            title="Context people"
          />
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders a titled scope list with a compact empty state.
function ScopeSection<TItem>({
  title,
  emptyLabel,
  items,
  renderItem
}: {
  emptyLabel: string;
  items: TItem[];
  renderItem(item: TItem): ReactNode;
  title: string;
}): ReactNode {
  return (
    <Stack spacing={1}>
      <Typography sx={{ fontWeight: 900 }}>{title}</Typography>
      {items.length === 0 ? (
        <Alert severity={title === "Context people" ? "info" : "warning"}>{emptyLabel}</Alert>
      ) : (
        <Stack spacing={1}>{items.map((item) => renderItem(item))}</Stack>
      )}
    </Stack>
  );
}

// Renders one processed source included in the build scope.
function SourceScopeItem({ source }: { source: SourceBindingSummary }): ReactNode {
  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25 }}>
      <Stack spacing={1}>
        <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? source.sourceDocumentId}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              {source.sourceDocumentId}
            </Typography>
          </Stack>
          <Chip color="success" label={source.bindingStatus} size="small" />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${source.confirmedBindingCount}/${source.speakerCount} speakers`} size="small" />
          <Chip label={`${source.canonicalMessageCount} messages`} size="small" />
          <Chip label={source.lifecycleStatus} size="small" />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders one target or context role included in the build scope.
function RoleScopeItem({ role }: { role: WorkspaceRole }): ReactNode {
  return (
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25 }}>
      <Stack spacing={0.75}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{role.displayName}</Typography>
          <Chip label={role.profileClass} size="small" />
        </Box>
        <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
          {role.note.length === 0 ? "No note" : role.note}
        </Typography>
      </Stack>
    </Box>
  );
}

// Renders the action state and the latest queued run returned by the API.
function ProfileBuildActionCard({
  canStart,
  isStarting,
  startResult,
  onStartBuild
}: {
  canStart: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  startResult: StartProfileBuildResponse | undefined;
}): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={2}>
          <Typography component="h3" variant="h3">
            Build run
          </Typography>
          <Button
            disabled={!canStart || isStarting}
            endIcon={<ArrowForwardIcon />}
            onClick={onStartBuild}
            sx={{ alignSelf: "flex-start" }}
            variant="contained"
          >
            {isStarting ? "Starting" : "Start Profile Build"}
          </Button>
          {canStart ? null : (
            <Alert severity="warning">A processed source and one target person are required before Profile Build can start.</Alert>
          )}
          {startResult === undefined ? (
            <Alert severity="info">No profile build started in this browser session.</Alert>
          ) : (
            <QueuedBuildRun result={startResult} />
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders the queued run, step, and outbox metadata returned after starting a build.
function QueuedBuildRun({ result }: { result: StartProfileBuildResponse }): ReactNode {
  return (
    <Stack spacing={1.5}>
      <Alert severity="success">Build queued</Alert>
      <BuildRunField label="profileBuildRunId" value={result.run.id} />
      <BuildRunField label="status" value={result.run.status} />
      <BuildRunField label="targetRoles" value={`${result.run.targetRoleIds.length}`} />
      <BuildRunField label="sourceDocuments" value={`${result.run.sourceDocumentIds.length}`} />
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {result.steps.map((step) => (
          <Chip key={step.id} label={`${step.stepName}: ${step.status}`} size="small" />
        ))}
      </Box>
      <BuildRunField label="outbox" value={`${result.outbox.jobName} / ${result.outbox.jobId}`} />
    </Stack>
  );
}

// Renders one build response metadata field.
function BuildRunField({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "140px 1fr" } }}>
      <Typography sx={{ color: "text.secondary", fontWeight: 800 }}>{label}</Typography>
      <Typography sx={{ minWidth: 0, overflowWrap: "anywhere" }}>{value}</Typography>
    </Box>
  );
}
