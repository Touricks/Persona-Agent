// Client-rendered workspace Profile Build page backed by Product API read models.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  profileBuildDomainMetadataMap,
  profileBuildExplainabilityStepNames,
  profileBuildStepMetadataMap,
  type ProfileSection,
  type SourceBindingSummary,
  type TraceConsoleProfileBuildDomainProgress,
  type TraceConsoleProfileBuildExplainabilityResponse,
  type TraceConsoleProfileBuildStepView,
  type WorkspaceRole
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { shouldPollProfileBuildRun } from "./profile-build-explainability";
import {
  buildDefaultProfileBuildRequest,
  loadProfileBuildRunDetail,
  loadProfileBuildView,
  selectProcessedSources,
  selectUnavailableProcessedSources,
  selectRolesByProfileClass,
  startProfileBuild,
  type ProfileBuildApiErrorState,
  type ProfileBuildRunDetailResult,
  type ProfileBuildReadyState,
  type StartProfileBuildResult,
  type ProfileBuildViewState
} from "./profile-build-client";

interface ProfileBuildPageProps {
  workspaceId: string;
}

interface ProfileBuildContentProps {
  expandListsForServerRender?: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  runDetailState: ProfileBuildRunDetailState;
  state: ProfileBuildViewState;
  workspaceId: string;
}

type ProfileBuildMutationKind = "idle" | "starting";
type ProfileBuildRunDetailState =
  | { status: "idle" }
  | { status: "loading"; profileBuildRunId: string }
  | { status: "ready"; detail: TraceConsoleProfileBuildExplainabilityResponse }
  | (ProfileBuildApiErrorState & { profileBuildRunId: string });
type TimelineStepStatus = TraceConsoleProfileBuildStepView["status"] | "not_available";
type TimelineStepRow = Omit<TraceConsoleProfileBuildStepView, "status" | "hasPersistedRow" | "outputSummary"> & {
  status: TimelineStepStatus;
  hasPersistedRow?: boolean;
  outputSummary?: Record<string, unknown>;
};
type DomainProgressStatus = TraceConsoleProfileBuildDomainProgress["status"] | "not_available";
type DomainProgressRow = Omit<TraceConsoleProfileBuildDomainProgress, "candidateCount" | "rejectedCount" | "status" | "verifiedCount"> & {
  candidateCount?: number;
  rejectedCount?: number;
  status: DomainProgressStatus;
  verifiedCount?: number;
};

// Renders the stateful Profile Build page inside the workspace shell.
export function ProfileBuildPage({ workspaceId }: ProfileBuildPageProps): ReactNode {
  const [viewState, setViewState] = useState<ProfileBuildViewState>({ status: "loading" });
  const [mutationKind, setMutationKind] = useState<ProfileBuildMutationKind>("idle");
  const [actionError, setActionError] = useState<ProfileBuildApiErrorState>();
  const [activeRunId, setActiveRunId] = useState<string>();
  const [runDetailState, setRunDetailState] = useState<ProfileBuildRunDetailState>({ status: "idle" });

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

  useEffect(() => {
    if (activeRunId === undefined) {
      return;
    }

    const profileBuildRunId = activeRunId;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Polls the persisted trace detail route so browser state is never the durable run truth.
    async function pollRunDetail(): Promise<void> {
      const result = await loadProfileBuildRunDetail(workspaceId, profileBuildRunId);
      if (cancelled) {
        return;
      }

      if (isProfileBuildApiErrorState(result)) {
        setRunDetailState({ ...result, profileBuildRunId });
        return;
      }

      setRunDetailState({ status: "ready", detail: result });
      if (shouldPollProfileBuildRun(result.run.status)) {
        timer = setTimeout(() => {
          void pollRunDetail();
        }, 2000);
      }
    }

    setRunDetailState({ status: "loading", profileBuildRunId });
    void pollRunDetail();

    return () => {
      cancelled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [activeRunId, workspaceId]);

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

    setActiveRunId(result.run.id);
    setRunDetailState({ status: "loading", profileBuildRunId: result.run.id });
    setMutationKind("idle");
  }

  return (
    <AppShell activeRoute="profileBuild" workspaceId={workspaceId}>
      <Box
        data-screen-label="Profile Build"
        sx={{
          display: "flex",
          flexDirection: "column",
          height: { xs: "auto", lg: "100%" },
          maxWidth: 1180,
          minHeight: 0,
          overflow: { xs: "visible", lg: "hidden" }
        }}
      >
        <Stack spacing={0.75} sx={{ flexShrink: 0 }}>
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            Profile Build
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6, maxWidth: 760 }}>
            Watch extraction, verification, and merge turn processed conversations into five-domain memory.
          </Typography>
        </Stack>

        {actionError === undefined ? null : (
          <Box sx={{ ...glassPanelSx, borderColor: "rgba(248, 113, 113, 0.34)", flexShrink: 0, mt: 2 }}>
            <Alert severity="error" sx={{ bgcolor: "transparent" }}>
              <Typography component="p" sx={{ fontWeight: 800 }}>
                {actionError.errorCode}
              </Typography>
              <Typography component="p">{actionError.message}</Typography>
            </Alert>
          </Box>
        )}

        <Box sx={{ flex: { lg: 1 }, minHeight: 0, mt: 2, overflow: { xs: "visible", lg: "hidden" } }}>
          <ProfileBuildContent
            isStarting={mutationKind === "starting"}
            onStartBuild={() => {
              void handleStartBuild();
            }}
            runDetailState={runDetailState}
            state={viewState}
            workspaceId={workspaceId}
          />
        </Box>
      </Box>
    </AppShell>
  );
}

// Narrows Profile Build client results to typed API error states.
function isProfileBuildApiErrorState(
  result: ProfileBuildRunDetailResult | StartProfileBuildResult
): result is ProfileBuildApiErrorState {
  return "status" in result && result.status === "error";
}

// Renders loading, error, empty, and data-ready Profile Build states.
export function ProfileBuildContent({
  state,
  runDetailState,
  isStarting,
  onStartBuild,
  workspaceId,
  expandListsForServerRender = false
}: ProfileBuildContentProps): ReactNode {
  if (state.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, mt: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography>Loading profile build scope</Typography>
        </Stack>
      </Box>
    );
  }

  if (state.status === "error") {
    return (
      <Box sx={{ ...glassPanelSx, borderColor: "rgba(248, 113, 113, 0.34)", mt: 3 }}>
        <Alert severity="error" sx={{ bgcolor: "transparent" }}>
          <Typography component="p" sx={{ fontWeight: 800 }}>
            {state.errorCode}
          </Typography>
          <Typography component="p">{state.message}</Typography>
        </Alert>
      </Box>
    );
  }

  return (
    <ProfileBuildReadyContent
      expandListsForServerRender={expandListsForServerRender}
      isStarting={isStarting}
      onStartBuild={onStartBuild}
      runDetailState={runDetailState}
      state={state}
      workspaceId={workspaceId}
    />
  );
}

// Renders source, role, and queued-run sections for a ready build scope.
function ProfileBuildReadyContent({
  state,
  runDetailState,
  isStarting,
  onStartBuild,
  workspaceId,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  runDetailState: ProfileBuildRunDetailState;
  state: ProfileBuildReadyState;
  workspaceId: string;
}): ReactNode {
  const processedSources = useMemo(() => selectProcessedSources(state.sources), [state.sources]);
  const unavailableProcessedSources = useMemo(() => selectUnavailableProcessedSources(state.sources), [state.sources]);
  const targetRoles = useMemo(() => selectRolesByProfileClass(state.roles, "target"), [state.roles]);
  const contextRoles = useMemo(() => selectRolesByProfileClass(state.roles, "context"), [state.roles]);
  const canStart = buildDefaultProfileBuildRequest(state.sources, state.roles) !== undefined;
  const runDetail = runDetailState.status === "ready" ? runDetailState.detail : undefined;

  return (
    <Stack spacing={2.25} sx={{ height: { xs: "auto", lg: "100%" }, minHeight: 0, overflow: { xs: "visible", lg: "hidden" } }}>
      <Box sx={{ flexShrink: 0 }}>
        <BuildReadinessCard
          contextRoleCount={contextRoles.length}
          processedSourceCount={processedSources.length}
          targetRoleCount={targetRoles.length}
          totalSourceCount={state.sources.length}
          unavailableProcessedSourceCount={unavailableProcessedSources.length}
        />
      </Box>
      <Box sx={{ flexShrink: 0 }}>
        <TargetScopeStrip contextRoles={contextRoles} targetRoles={targetRoles} />
      </Box>

      <Grid container spacing={2.25} sx={{ flex: { lg: 1 }, minHeight: 0 }}>
        <Grid size={{ xs: 12, lg: 8 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <Stack
            data-testid="profile-build-primary-column"
            spacing={2.25}
            sx={{ height: { lg: "100%" }, minHeight: 0, overflowY: { lg: "auto" }, pr: { lg: 0.5 } }}
          >
            <ProfileBuildSteps expandListsForServerRender={expandListsForServerRender} steps={runDetail?.stepViews} />
            <ProfileBuildDomainProgressCards domainProgress={runDetail?.domainProgress} />
            {runDetail === undefined ? null : (
              <PersistedBuildRun
                detail={runDetail}
                expandListsForServerRender={expandListsForServerRender}
                roles={state.roles}
                sources={state.sources}
                workspaceId={workspaceId}
              />
            )}
          </Stack>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <Stack
            data-testid="profile-build-side-column"
            spacing={2.25}
            sx={{ height: { lg: "100%" }, minHeight: 0, overflowY: { lg: "auto" }, pr: { lg: 0.5 } }}
          >
            <ProfileBuildActionCard
              canStart={canStart}
              isStarting={isStarting}
              onStartBuild={onStartBuild}
              runDetailState={runDetailState}
              unavailableProcessedSourceCount={unavailableProcessedSources.length}
              workspaceId={workspaceId}
            />
            <ProfileBuildScopeCard
              contextRoles={contextRoles}
              expandListsForServerRender={expandListsForServerRender}
              processedSources={processedSources}
              targetRoles={targetRoles}
            />
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  );
}

// Renders the target and context role scope selected by Product API read models.
function TargetScopeStrip({
  targetRoles,
  contextRoles
}: {
  contextRoles: WorkspaceRole[];
  targetRoles: WorkspaceRole[];
}): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(168, 85, 247, 0.28)", p: { xs: 1.6, md: 1.8 } }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.4} sx={{ alignItems: { xs: "stretch", md: "center" } }}>
        <Box sx={{ flexShrink: 0, minWidth: 168 }}>
          <Typography data-testid="build-scope-strip-title" sx={panelEyebrowSx}>Target scope</Typography>
          <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", lineHeight: 1.6, mt: 0.5 }}>
            People included in this build.
          </Typography>
        </Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{ flexWrap: "wrap", gap: 1, justifyContent: { xs: "flex-start", md: "flex-end" }, maxHeight: 72, overflowY: "auto" }}
        >
          {targetRoles.length === 0 ? (
            <Chip label="No target people" size="small" sx={warningChipSx} />
          ) : (
            targetRoles.map((role) => <RoleScopeChip key={role.id} role={role} />)
          )}
          {contextRoles.length === 0 ? (
            <Chip label="No context people" size="small" sx={neutralChipSx} />
          ) : (
            contextRoles.map((role) => <RoleScopeChip key={role.id} role={role} />)
          )}
        </Stack>
      </Stack>
    </Box>
  );
}

// Renders one compact target or context scope chip.
function RoleScopeChip({ role }: { role: WorkspaceRole }): ReactNode {
  const isTarget = role.profileClass === "target";

  return (
    <Chip
      label={`${role.displayName} · ${role.profileClass}`}
      size="small"
      sx={isTarget ? purpleChipSx : amberChipSx}
    />
  );
}

// Renders the build readiness facts used to enable or block Profile Build.
function BuildReadinessCard({
  totalSourceCount,
  processedSourceCount,
  unavailableProcessedSourceCount,
  targetRoleCount,
  contextRoleCount
}: {
  contextRoleCount: number;
  processedSourceCount: number;
  targetRoleCount: number;
  totalSourceCount: number;
  unavailableProcessedSourceCount: number;
}): ReactNode {
  const bindingReady = processedSourceCount > 0;
  const targetReady = targetRoleCount > 0;
  const readyToQueue = bindingReady && targetReady;

  return (
    <Box sx={{ ...glassPanelSx, borderColor: readyToQueue ? "rgba(34, 211, 238, 0.34)" : "rgba(245, 158, 11, 0.30)" }}>
      <Stack spacing={1.7}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Box>
            <Typography component="h2" data-testid="build-readiness-title" sx={panelEyebrowSx}>
              Build readiness
            </Typography>
            <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", lineHeight: 1.6, mt: 0.55 }}>
              Source readiness, speaker binding, and target role scope are checked before a build can queue.
            </Typography>
          </Box>
          <Chip label={readyToQueue ? "ready to queue" : "blocked"} size="small" sx={readyToQueue ? successChipSx : warningChipSx} />
        </Box>
        <Grid container spacing={1.2}>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact
              label="Source readiness"
              tone={processedSourceCount > 0 ? "success" : "warning"}
              value={`${processedSourceCount} buildable / ${totalSourceCount} total`}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact
              label="Binding readiness"
              tone={bindingReady ? "success" : "warning"}
              value={bindingReady ? "Processed source available" : "Bind speakers first"}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact
              label="Target roles"
              tone={targetReady ? "success" : "warning"}
              value={`${targetRoleCount} target${targetRoleCount === 1 ? "" : "s"}`}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact label="Context roles" tone="info" value={`${contextRoleCount} context`} />
          </Grid>
        </Grid>
        {unavailableProcessedSourceCount === 0 ? null : (
          <Box sx={noticePanelSx}>
            {unavailableProcessedSourceCount} processed source
            {unavailableProcessedSourceCount === 1 ? " is" : "s are"} retained only as history after cleanup.
          </Box>
        )}
      </Stack>
    </Box>
  );
}

// Renders one compact build readiness fact.
function ReadinessFact({
  label,
  value,
  tone
}: {
  label: string;
  tone: "success" | "warning" | "info";
  value: string;
}): ReactNode {
  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={0.75}>
        <Typography sx={{ color: "#8a93a8", fontSize: "0.72rem", fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase" }}>
          {label}
        </Typography>
        <Chip
          label={value}
          size="small"
          sx={tone === "success" ? successChipSx : tone === "warning" ? warningChipSx : infoChipSx}
        />
      </Stack>
    </Box>
  );
}

// Renders the backend-owned source and role scope that will enter the build request.
function ProfileBuildScopeCard({
  processedSources,
  targetRoles,
  contextRoles,
  expandListsForServerRender = false
}: {
  contextRoles: WorkspaceRole[];
  expandListsForServerRender?: boolean;
  processedSources: SourceBindingSummary[];
  targetRoles: WorkspaceRole[];
}): ReactNode {
  const newestProcessedSource = selectNewestProcessedSource(processedSources);

  return (
    <Box sx={{ ...glassPanelSx, height: "100%", p: { xs: 2, md: 2.25 } }}>
      <Stack spacing={2}>
        <Typography component="h2" data-testid="build-scope-card-title" sx={panelEyebrowSx}>
          Build scope
        </Typography>

        <Stack spacing={1}>
          <Typography sx={{ color: "#c7cede", fontSize: "0.78rem", fontWeight: 900 }}>Processed sources</Typography>
          {newestProcessedSource === undefined ? (
            <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)" }}>
              Process a source in Role Registry before starting Profile Build.
            </Box>
          ) : (
            <ExpandableListSection
              count={processedSources.length}
              dialogTitle="Processed sources"
              disablePortalForServerRender={expandListsForServerRender}
              initialExpanded={expandListsForServerRender}
              latest={<SourceScopeItem source={newestProcessedSource} />}
            >
              <Stack spacing={1}>
                {processedSources.map((source) => (
                  <SourceScopeItem key={source.sourceDocumentId} source={source} />
                ))}
              </Stack>
            </ExpandableListSection>
          )}
        </Stack>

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
    </Box>
  );
}

// Returns the most recently imported processed source for the collapsed scope view.
function selectNewestProcessedSource(sources: SourceBindingSummary[]): SourceBindingSummary | undefined {
  return [...sources].sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0];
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
      <Typography sx={{ color: "#c7cede", fontSize: "0.78rem", fontWeight: 900 }}>{title}</Typography>
      {items.length === 0 ? (
        <Box sx={{ ...noticePanelSx, borderColor: title === "Context people" ? "rgba(34, 211, 238, 0.20)" : "rgba(245, 158, 11, 0.28)" }}>{emptyLabel}</Box>
      ) : (
        <Box data-testid={`profile-build-scope-${scopeSectionTestId(title)}`} sx={{ maxHeight: 240, overflowY: "auto", pr: 0.5 }}>
          <Stack spacing={1}>{items.map((item) => renderItem(item))}</Stack>
        </Box>
      )}
    </Stack>
  );
}

// Renders one processed source included in the build scope.
function SourceScopeItem({ source }: { source: SourceBindingSummary }): ReactNode {
  return (
    <Box sx={subtlePanelSx}>
      <Stack spacing={1}>
        <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? "Untitled source"}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              Imported {source.createdAt}
            </Typography>
          </Stack>
          <Chip label={source.bindingStatus} size="small" sx={successChipSx} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${source.confirmedBindingCount}/${source.speakerCount} speakers`} size="small" sx={neutralChipSx} />
          <Chip label={`${source.canonicalMessageCount} messages`} size="small" sx={neutralChipSx} />
          <Chip label={source.lifecycleStatus} size="small" sx={neutralChipSx} />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders one target or context role included in the build scope.
function RoleScopeItem({ role }: { role: WorkspaceRole }): ReactNode {
  return (
    <Box sx={subtlePanelSx}>
      <Stack spacing={0.75}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{role.displayName}</Typography>
          <Chip label={role.profileClass} size="small" sx={role.profileClass === "target" ? purpleChipSx : amberChipSx} />
        </Box>
        <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
          {role.note.length === 0 ? "No note" : role.note}
        </Typography>
      </Stack>
    </Box>
  );
}

// Converts a scope section title into a stable test id fragment.
function scopeSectionTestId(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "");
}

// Renders the action state and the latest queued run returned by the API.
function ProfileBuildActionCard({
  canStart,
  isStarting,
  runDetailState,
  onStartBuild,
  unavailableProcessedSourceCount,
  workspaceId
}: {
  canStart: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  runDetailState: ProfileBuildRunDetailState;
  unavailableProcessedSourceCount: number;
  workspaceId: string;
}): ReactNode {
  const traceHref =
    runDetailState.status === "ready"
      ? `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(runDetailState.detail.run.id)}`
      : `/workspaces/${encodeURIComponent(workspaceId)}/trace`;

  return (
    <Box sx={{ ...glassPanelSx, height: "100%", p: { xs: 2, md: 2.25 } }}>
      <Stack spacing={1.75}>
        <Typography component="h2" data-testid="build-run-title" sx={panelEyebrowSx}>
          Build run
        </Typography>
        <Button
          disabled={!canStart || isStarting}
          endIcon={<ArrowForwardIcon />}
          fullWidth
          onClick={onStartBuild}
          variant="contained"
        >
          {isStarting ? "Starting" : "Start Profile Build"}
        </Button>
        {canStart ? null : (
          <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)" }}>
            A processed source and one target person are required before Profile Build can start.
          </Box>
        )}
        {unavailableProcessedSourceCount === 0 ? null : (
          <Box sx={noticePanelSx}>
            {unavailableProcessedSourceCount} processed source
            {unavailableProcessedSourceCount === 1 ? " has" : "s have"} already been discarded after Profile Build retention.
            Open Profile Preview to inspect saved Persona profiles, or re-upload the source before starting another build.
          </Box>
        )}
        {renderRunDetailState(runDetailState)}
        <Button LinkComponent={Link} href={traceHref} sx={{ justifyContent: "space-between" }} variant="outlined">
          {runDetailState.status === "ready" ? "Open profile-build trace" : "Open Trace Console"}
        </Button>
      </Stack>
    </Box>
  );
}

// Renders the latest Profile Build run status without inventing run truth.
function renderRunDetailState(runDetailState: ProfileBuildRunDetailState): ReactNode {
  if (runDetailState.status === "idle") {
    return <Box sx={noticePanelSx}>No profile build started yet.</Box>;
  }

  if (runDetailState.status === "loading") {
    return <Box sx={noticePanelSx}>Loading persisted build run.</Box>;
  }

  if (runDetailState.status === "error") {
    return (
      <Box sx={{ ...noticePanelSx, borderColor: "rgba(248, 113, 113, 0.34)", color: "#fca5a5" }}>
        <Typography component="p" sx={{ fontWeight: 900 }}>
          {runDetailState.errorCode}
        </Typography>
        <Typography component="p">{runDetailState.message}</Typography>
      </Box>
    );
  }

  return <BuildRunOutcomeBanner detail={runDetailState.detail} />;
}

// Renders persisted run detail from the Trace Console proxy.
function PersistedBuildRun({
  detail,
  expandListsForServerRender = false,
  sources,
  roles,
  workspaceId
}: {
  detail: TraceConsoleProfileBuildExplainabilityResponse;
  expandListsForServerRender?: boolean;
  roles: WorkspaceRole[];
  sources: SourceBindingSummary[];
  workspaceId: string;
}): ReactNode {
  const sourceById = new Map(sources.map((source) => [source.sourceDocumentId, source]));
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const providerTraceSummary = summarizeProviderTraces(detail);
  const traceDetailHref = `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(detail.run.id)}`;

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.24)" }}>
      <Stack spacing={1}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Run metadata
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`status: ${detail.run.status}`} size="small" sx={runStatusChipSx(detail.run.status)} />
          <Chip label={`policy: ${detail.run.policyVersion}`} size="small" sx={neutralChipSx} />
          <Chip label={`prompt: ${detail.run.promptVersion}`} size="small" sx={neutralChipSx} />
          <Chip label={`updated: ${detail.run.updatedAt}`} size="small" sx={neutralChipSx} />
        </Box>
      </Stack>

      <Grid container spacing={2} sx={{ mt: 2 }}>
        <Grid size={{ xs: 12, md: 6 }}>
          <BuildRunSummaryList
            emptyLabel="No source documents recorded for this run."
            ids={detail.run.sourceDocumentIds}
            renderItem={(sourceDocumentId) => {
              const source = sourceById.get(sourceDocumentId);

              return source === undefined
                ? "Source recorded in trace detail"
                : `${source.filename ?? "Untitled source"} (${source.canonicalMessageCount} messages)`;
            }}
            title="Source documents"
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <BuildRunSummaryList
            emptyLabel="No target roles recorded for this run."
            ids={detail.run.targetRoleIds}
            renderItem={(roleId) => {
              const role = roleById.get(roleId);

              return role === undefined ? "Role recorded in trace detail" : `${role.displayName} (${role.profileClass})`;
            }}
            title="Target roles"
          />
        </Grid>
      </Grid>

      <Grid container spacing={2} sx={{ mt: 2 }}>
        <Grid size={{ xs: 12, lg: 4 }}>
          <ProviderTraceSummary providerTraceSummary={providerTraceSummary} />
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <CandidateAndRejectionSummary detail={detail} disablePortalForServerRender={expandListsForServerRender} roleById={roleById} />
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }}>
          <MergeVersionRetentionSummary detail={detail} disablePortalForServerRender={expandListsForServerRender} roleById={roleById} sourceById={sourceById} />
        </Grid>
      </Grid>

      {detail.issues.length === 0 ? null : (
        <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)", mt: 2 }}>
          <Typography component="p" sx={{ fontWeight: 900 }}>
            Issues
          </Typography>
          <ExpandableListSection
            count={detail.issues.length}
            dialogTitle="Profile Build issues"
            disablePortalForServerRender={expandListsForServerRender}
            initialExpanded={expandListsForServerRender}
            latest={renderBuildIssue(detail.issues[detail.issues.length - 1])}
          >
            <Stack spacing={0.75}>{detail.issues.map((issue) => renderBuildIssue(issue))}</Stack>
          </ExpandableListSection>
        </Box>
      )}

      {detail.run.warnings.length === 0 ? null : (
        <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)", mt: 2 }}>
          <Typography component="p" sx={{ fontWeight: 900 }}>
            Redacted warnings
          </Typography>
          <ExpandableListSection
            count={detail.run.warnings.length}
            dialogTitle="Profile Build warnings"
            disablePortalForServerRender={expandListsForServerRender}
            initialExpanded={expandListsForServerRender}
            latest={renderBuildWarning(detail.run.warnings[detail.run.warnings.length - 1])}
          >
            <Stack spacing={0.75}>{detail.run.warnings.map((warning) => renderBuildWarning(warning))}</Stack>
          </ExpandableListSection>
        </Box>
      )}

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { xs: "stretch", sm: "center" }, mt: 2 }}>
        <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`} variant="outlined">
          Open Trace Console
        </Button>
        <Button LinkComponent={Link} href={traceDetailHref} variant="outlined">
          Open profile-build trace
        </Button>
      </Stack>
    </Box>
  );
}

// Renders user-facing status copy for the persisted build run status.
function BuildRunOutcomeBanner({ detail }: { detail: TraceConsoleProfileBuildExplainabilityResponse }): ReactNode {
  const copyByStatus: Record<TraceConsoleProfileBuildExplainabilityResponse["run"]["status"], { title: string; body: string }> = {
    queued: {
      title: "Build queued",
      body: "The workflow has been accepted and is waiting for worker execution."
    },
    running: {
      title: "Build running",
      body: "The worker is updating persisted trace state as the build progresses."
    },
    completed: {
      title: "Build completed",
      body: "A Persona profile version was saved when the workflow produced accepted changes."
    },
    completed_no_delta: {
      title: "No profile delta",
      body: "No profile version was saved for this run."
    },
    failed: {
      title: "Build failed",
      body: "The main page shows only redacted error and warning summaries. Open Trace for persisted details."
    },
    cancelled: {
      title: "Build cancelled",
      body: "The workflow did not complete and no new profile version should be assumed."
    }
  };
  const copy = copyByStatus[detail.run.status];

  return (
    <Box sx={{ ...noticePanelSx, borderColor: runStatusBorder(detail.run.status), color: runStatusText(detail.run.status) }}>
      <Typography component="p" sx={{ fontWeight: 800 }}>
        {copy.title}
      </Typography>
      <Typography component="p">{copy.body}</Typography>
    </Box>
  );
}

// Renders one redacted Profile Build issue row for collapsed and expanded views.
function renderBuildIssue(issue: TraceConsoleProfileBuildExplainabilityResponse["issues"][number] | undefined): ReactNode {
  if (issue === undefined) {
    return null;
  }

  return (
    <Typography key={`${issue.issueCode}:${issue.createdAt}`} component="p">
      {issue.issueCode}: {issue.message}
    </Typography>
  );
}

// Renders one redacted Profile Build warning row for collapsed and expanded views.
function renderBuildWarning(warning: string | undefined): ReactNode {
  if (warning === undefined) {
    return null;
  }

  return (
    <Typography key={warning} component="p">
      {warning}
    </Typography>
  );
}

// Renders redacted provider-trace counts without showing provider payloads.
function ProviderTraceSummary({
  providerTraceSummary
}: {
  providerTraceSummary: ReturnType<typeof summarizeProviderTraces>;
}): ReactNode {
  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={1}>
        <Typography component="h3" sx={panelEyebrowSx}>
        Redacted provider traces
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${providerTraceSummary.total} total`} size="small" sx={neutralChipSx} />
          <Chip label={`${providerTraceSummary.parsed} parsed`} size="small" sx={successChipSx} />
          <Chip label={`${providerTraceSummary.rejected} rejected`} size="small" sx={warningChipSx} />
          <Chip label={`${providerTraceSummary.failed} failed`} size="small" sx={providerTraceSummary.failed > 0 ? errorChipSx : neutralChipSx} />
        </Box>
        {providerTraceSummary.total === 0 ? <Box sx={noticePanelSx}>Extraction has not run yet.</Box> : null}
      </Stack>
    </Box>
  );
}

// Renders candidate and rejection count summaries from persisted verification rows.
function CandidateAndRejectionSummary({
  detail,
  disablePortalForServerRender = false,
  roleById
}: {
  disablePortalForServerRender?: boolean;
  detail: TraceConsoleProfileBuildExplainabilityResponse;
  roleById: Map<string, WorkspaceRole>;
}): ReactNode {
  const summaries = detail.candidateDetail.summaries;
  if (summaries.length === 0) {
    return <Box sx={{ ...subtlePanelSx, height: "100%" }}>No verified candidates have been recorded.</Box>;
  }
  const latestSummary = summaries[summaries.length - 1];

  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={1.25}>
        <Typography component="h3" sx={panelEyebrowSx}>
          Candidate and rejection summary
        </Typography>
        <ExpandableListSection
          count={summaries.length}
          dialogTitle="Candidate and rejection summary"
          disablePortalForServerRender={disablePortalForServerRender}
          initialExpanded={disablePortalForServerRender}
          latest={renderCandidateSummaryCard(latestSummary, roleById)}
        >
          <Stack spacing={1}>{summaries.map((summary) => renderCandidateSummaryCard(summary, roleById))}</Stack>
        </ExpandableListSection>
      </Stack>
    </Box>
  );
}

// Renders one persisted candidate summary card for collapsed and expanded views.
function renderCandidateSummaryCard(
  summary: TraceConsoleProfileBuildExplainabilityResponse["candidateDetail"]["summaries"][number] | undefined,
  roleById: Map<string, WorkspaceRole>
): ReactNode {
  if (summary === undefined) {
    return null;
  }

  const roleName = summary.targetRoleId === undefined ? "Unassigned target" : roleById.get(summary.targetRoleId)?.displayName ?? "Target recorded in trace detail";

  return (
    <Box key={`${summary.targetRoleId ?? "unassigned"}:${summary.section}`} sx={nestedPanelSx}>
      <Stack spacing={1}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.25}>
            <Typography sx={{ fontWeight: 900 }}>{profileDomainProductName(summary.section)}</Typography>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              {roleName}
            </Typography>
          </Stack>
          <Chip label={profileDomainDisplayLabel(summary.section)} size="small" sx={infoChipSx} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${summary.totalCount} candidates`} size="small" sx={neutralChipSx} />
          <Chip label={`${summary.acceptedCount} accepted`} size="small" sx={successChipSx} />
          <Chip label={`${summary.rejectedCount} rejected`} size="small" sx={summary.rejectedCount > 0 ? warningChipSx : neutralChipSx} />
        </Box>
        {summary.rejectionReasons.length === 0 ? null : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {summary.rejectionReasons.map((reason) => (
              <Chip key={reason.reason} label={`${reason.reason}: ${reason.count}`} size="small" sx={warningChipSx} />
            ))}
          </Box>
        )}
      </Stack>
    </Box>
  );
}

// Renders persisted merge, version-save, head movement, and retention outcomes.
function MergeVersionRetentionSummary({
  detail,
  disablePortalForServerRender = false,
  roleById,
  sourceById
}: {
  disablePortalForServerRender?: boolean;
  detail: TraceConsoleProfileBuildExplainabilityResponse;
  roleById: Map<string, WorkspaceRole>;
  sourceById: Map<string, SourceBindingSummary>;
}): ReactNode {
  const hasMergeSummary = Object.keys(detail.mergeSummary).length > 0;
  const savedVersions = detail.versionCommits;
  const retentionResult = detail.retentionResult;

  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={1.25}>
        <Typography component="h3" sx={panelEyebrowSx}>
          Merge, version, and retention summary
        </Typography>
      {hasMergeSummary ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {Object.entries(detail.mergeSummary).map(([key, value]) => (
            <Chip key={key} label={`${key}: ${formatSummaryValue(value)}`} size="small" sx={neutralChipSx} />
          ))}
        </Box>
      ) : (
        <Box sx={noticePanelSx}>No merge summary has been recorded.</Box>
      )}

      {savedVersions.length === 0 ? (
        <Box sx={noticePanelSx}>No profile version was saved for this run.</Box>
      ) : (
        <ExpandableListSection
          count={savedVersions.length}
          dialogTitle="Saved Persona versions"
          disablePortalForServerRender={disablePortalForServerRender}
          initialExpanded={disablePortalForServerRender}
          latest={renderSavedVersionCard(savedVersions[savedVersions.length - 1], roleById)}
        >
          <Stack spacing={1}>{savedVersions.map((commit) => renderSavedVersionCard(commit, roleById))}</Stack>
        </ExpandableListSection>
      )}

      {detail.headMovements.length === 0 ? null : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${detail.headMovements.length} head movement${detail.headMovements.length === 1 ? "" : "s"}`} size="small" sx={successChipSx} />
          {detail.headMovements.map((movement) => (
            <Chip key={movement.id} label={`${movement.reason} by ${movement.requestedBy}`} size="small" sx={neutralChipSx} />
          ))}
        </Box>
      )}

      {retentionResult === undefined ? (
        <Box sx={noticePanelSx}>No retention cleanup result has been recorded.</Box>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip
            label={`${retentionResult.discardedSourceDocumentIds.length} source${retentionResult.discardedSourceDocumentIds.length === 1 ? "" : "s"} discarded`}
            size="small"
            sx={warningChipSx}
          />
          <Chip label={`${retentionResult.redactedCanonicalMessageCount} canonical messages redacted`} size="small" sx={neutralChipSx} />
          {retentionResult.discardedSourceDocumentIds.map((sourceDocumentId) => {
            const source = sourceById.get(sourceDocumentId);

            return <Chip key={sourceDocumentId} label={source?.filename ?? "Source recorded in trace detail"} size="small" sx={neutralChipSx} />;
          })}
        </Box>
      )}
      </Stack>
    </Box>
  );
}

// Renders one saved Persona version card without exposing raw commit identifiers.
function renderSavedVersionCard(
  commit: TraceConsoleProfileBuildExplainabilityResponse["versionCommits"][number] | undefined,
  roleById: Map<string, WorkspaceRole>
): ReactNode {
  if (commit === undefined) {
    return null;
  }

  const roleName = roleById.get(commit.targetRoleId)?.displayName ?? "Target recorded in trace detail";

  return (
    <Box key={commit.id} sx={nestedPanelSx}>
      <Stack spacing={0.75}>
        <Typography sx={{ fontWeight: 900 }}>version #{commit.commitNumber}</Typography>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {roleName} saved from {commit.trigger} at {commit.createdAt}
        </Typography>
      </Stack>
    </Box>
  );
}

// Renders source and role id summaries for a persisted build run.
function BuildRunSummaryList({
  emptyLabel,
  ids,
  renderItem,
  title
}: {
  emptyLabel: string;
  ids: string[];
  renderItem(id: string): string;
  title: string;
}): ReactNode {
  return (
    <Stack spacing={0.75} sx={{ ...subtlePanelSx, height: "100%" }}>
      <Typography sx={panelEyebrowSx}>{title}</Typography>
      {ids.length === 0 ? (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {emptyLabel}
        </Typography>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {ids.map((id) => (
            <Chip key={id} label={renderItem(id)} size="small" sx={neutralChipSx} />
          ))}
        </Box>
      )}
    </Stack>
  );
}

// Renders the seven logical build steps with user-facing labels and explanations.
function ProfileBuildSteps({
  steps,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
  steps: TraceConsoleProfileBuildStepView[] | undefined;
}): ReactNode {
  const rows: TimelineStepRow[] = steps ?? buildUnavailableStepRows();
  const currentStep = selectCurrentStepRow(rows);

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.30)" }}>
      <Stack spacing={1.6}>
        <Typography component="h2" data-testid="build-timeline-title" sx={panelEyebrowSx}>
          Mission Control Timeline
        </Typography>
        <ExpandableListSection
          count={rows.length}
          dialogTitle="Mission Control Timeline"
          disablePortalForServerRender={expandListsForServerRender}
          expandLabel="Expand all steps"
          initialExpanded={expandListsForServerRender}
          latest={currentStep === undefined ? null : <ProfileBuildStepRow step={currentStep} />}
        >
          <Stack spacing={0}>
            {rows.map((step) => (
              <ProfileBuildStepRow key={step.stepName} step={step} />
            ))}
          </Stack>
        </ExpandableListSection>
      </Stack>
    </Box>
  );
}

// Picks the step to show while the timeline is collapsed: running first, then last finished, then first row.
function selectCurrentStepRow(rows: TimelineStepRow[]): TimelineStepRow | undefined {
  const runningStep = rows.find((row) => row.status === "running");
  if (runningStep !== undefined) {
    return runningStep;
  }

  const finishedStatuses = new Set(["succeeded", "failed", "rejected", "skipped"]);
  const lastFinishedStep = [...rows].reverse().find((row) => finishedStatuses.has(row.status));

  return lastFinishedStep ?? rows[0];
}

// Renders one Mission Control timeline step row.
function ProfileBuildStepRow({ step }: { step: TimelineStepRow }): ReactNode {
  return (
    <Box sx={{ borderLeft: "2px solid rgba(255, 255, 255, 0.10)", pb: 2, pl: 2.3, position: "relative" }}>
      <Box
        aria-hidden="true"
        sx={{
          background: stepDotColor(step.status),
          borderRadius: "50%",
          boxShadow: step.status === "running" ? "0 0 18px rgba(34, 211, 238, 0.58)" : "none",
          height: 12,
          left: -7,
          position: "absolute",
          top: 3,
          width: 12
        }}
      />
      <Stack spacing={0.8}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{step.label}</Typography>
          <StepStatusChip status={step.status} />
        </Box>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }} variant="body2">
          {step.description}
        </Typography>
        {step.status === "not_available" ? (
          <Typography sx={{ color: "#8a93a8" }} variant="body2">
            Not available yet. Start a build or wait for persisted trace detail.
          </Typography>
        ) : null}
        {step.status === "not_started" || (step.status === "queued" && step.startedAt === undefined) ? (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            This step has not started yet.
          </Typography>
        ) : null}
        {step.startedAt === undefined ? null : <BuildRunField label="startedAt" value={step.startedAt} />}
        {step.finishedAt === undefined ? null : <BuildRunField label="finishedAt" value={step.finishedAt} />}
        {step.errorSummary === undefined ? null : <BuildRunField label="Redacted error" value={JSON.stringify(step.errorSummary)} />}
      </Stack>
    </Box>
  );
}

// Renders five-domain progress without inventing extraction results.
function ProfileBuildDomainProgressCards({
  domainProgress
}: {
  domainProgress: TraceConsoleProfileBuildDomainProgress[] | undefined;
}): ReactNode {
  const rows: DomainProgressRow[] = domainProgress ?? buildUnavailableDomainRows();

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(168, 85, 247, 0.28)" }}>
      <Stack spacing={1.6}>
        <Typography component="h2" data-testid="build-domains-title" sx={panelEyebrowSx}>
          Five-Domain Extraction
        </Typography>
        <Grid container spacing={1.25}>
          {rows.map((domain) => (
            <Grid key={domain.section} size={{ xs: 12, sm: 6 }}>
              <Box sx={{ ...subtlePanelSx, height: "100%" }}>
              <Stack spacing={1}>
                <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
                  <Stack spacing={0.25}>
                    <Typography sx={{ fontWeight: 900 }}>{domain.label}</Typography>
                    <Typography sx={{ color: "text.secondary" }} variant="body2">
                      {profileDomainProductName(domain.section)}
                    </Typography>
                  </Stack>
                  <Chip label={domainStatusLabel(domain.status)} size="small" sx={domain.status === "recorded" ? successChipSx : neutralChipSx} />
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  <MetricBlock label="candidates" value={formatDomainMetric(domain.candidateCount)} />
                  <MetricBlock label="accepted" value={formatDomainMetric(domain.verifiedCount)} tone="success" />
                  <MetricBlock label="rejected" value={formatDomainMetric(domain.rejectedCount)} tone="error" />
                </Box>
                {domain.candidateCount === undefined ? (
                  <Typography sx={{ color: "text.secondary" }} variant="body2">
                    Not available yet. Domain counts require persisted run detail.
                  </Typography>
                ) : null}
                {domain.candidateCount === 0 ? (
                  <Typography sx={{ color: "text.secondary" }} variant="body2">
                    No extraction results have been recorded for this domain yet.
                  </Typography>
                ) : null}
              </Stack>
            </Box>
          </Grid>
        ))}
      </Grid>
      </Stack>
    </Box>
  );
}

// Renders one stable status chip for build steps.
function StepStatusChip({ status }: { status: TimelineStepStatus }): ReactNode {
  return <Chip label={stepStatusLabel(status)} size="small" sx={stepStatusChipSx(status)} />;
}

// Renders one fixed-width metric in a domain progress card.
function MetricBlock({
  label,
  value,
  tone = "neutral"
}: {
  label: string;
  tone?: "neutral" | "success" | "error";
  value: string;
}): ReactNode {
  const color = tone === "success" ? "#5eead4" : tone === "error" ? "#fca5a5" : "inherit";

  return (
    <Box sx={{ minWidth: 68 }}>
      <Typography sx={{ color, fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.05rem", fontWeight: 900 }}>{value}</Typography>
      <Typography sx={{ color: "#8a93a8", fontSize: "0.65rem" }}>{label}</Typography>
    </Box>
  );
}

// Summarizes provider trace parse statuses without treating traces as profile truth.
function summarizeProviderTraces(detail: TraceConsoleProfileBuildExplainabilityResponse): {
  failed: number;
  parsed: number;
  rejected: number;
  total: number;
} {
  return {
    total: detail.providerTraces.length,
    parsed: detail.providerTraces.filter((trace) => trace.parseStatus === "parsed").length,
    rejected: detail.providerTraces.filter((trace) => trace.parseStatus === "rejected").length,
    failed: detail.providerTraces.filter((trace) => trace.parseStatus === "failed").length
  };
}

// Returns the product-domain name used in PersonaDocument copy.
function profileDomainProductName(section: TraceConsoleProfileBuildDomainProgress["section"]): string {
  const names: Record<TraceConsoleProfileBuildDomainProgress["section"], string> = {
    role_profile: "RoleProfile",
    dialogue_style: "DialogueStyleProfile",
    decision_action: "DecisionActionProfile",
    relationship_memory: "RelationshipMemory",
    topic_memory: "TopicMemory"
  };

  return names[section];
}

// Returns the user-facing display label for a profile domain.
function profileDomainDisplayLabel(section: TraceConsoleProfileBuildDomainProgress["section"]): string {
  const labels: Record<TraceConsoleProfileBuildDomainProgress["section"], string> = {
    role_profile: "Role & Identity",
    dialogue_style: "Dialogue Style",
    decision_action: "Decision / Action",
    relationship_memory: "Relationships",
    topic_memory: "Topics"
  };

  return labels[section];
}

// Formats summary values as short labels without exposing raw nested payloads.
function formatSummaryValue(value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return "recorded";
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

// Builds canonical timeline rows for the pre-run empty state without claiming progress.
function buildUnavailableStepRows(): TimelineStepRow[] {
  return profileBuildExplainabilityStepNames.map((stepName) => ({
    stepName,
    label: profileBuildStepMetadataMap[stepName].label,
    description: profileBuildStepMetadataMap[stepName].description,
    status: "not_available"
  }));
}

// Builds canonical domain rows for the pre-run empty state without inventing counts.
function buildUnavailableDomainRows(): DomainProgressRow[] {
  return (Object.keys(profileBuildDomainMetadataMap) as ProfileSection[]).map((section) => ({
    section,
    label: profileBuildDomainMetadataMap[section].label,
    status: "not_available"
  }));
}

// Formats optional domain counts with an explicit unknown marker.
function formatDomainMetric(value: number | undefined): string {
  return value === undefined ? "—" : String(value);
}

// Returns compact copy for build domain progress status.
function domainStatusLabel(status: DomainProgressStatus): string {
  if (status === "not_available") {
    return "not available yet";
  }

  return status === "recorded" ? "recorded" : "not started";
}

// Returns compact copy for build step status.
function stepStatusLabel(status: TimelineStepStatus): string {
  if (status === "not_available") {
    return "not available yet";
  }

  return status.replaceAll("_", " ");
}

// Returns the timeline dot color for one build step status.
function stepDotColor(status: TimelineStepStatus): string {
  if (status === "succeeded") {
    return "#2dd4bf";
  }
  if (status === "failed" || status === "rejected") {
    return "#f87171";
  }
  if (status === "running") {
    return "#22d3ee";
  }
  if (status === "queued") {
    return "#93c5fd";
  }

  return "#5a6478";
}

// Returns the chip style for one build step status.
function stepStatusChipSx(status: TimelineStepStatus) {
  if (status === "succeeded") {
    return successChipSx;
  }
  if (status === "failed" || status === "rejected") {
    return errorChipSx;
  }
  if (status === "running" || status === "queued") {
    return infoChipSx;
  }
  if (status === "skipped") {
    return warningChipSx;
  }

  return neutralChipSx;
}

// Returns the chip style for a persisted run status.
function runStatusChipSx(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]) {
  if (status === "completed") {
    return successChipSx;
  }
  if (status === "failed") {
    return errorChipSx;
  }
  if (status === "queued" || status === "running") {
    return infoChipSx;
  }
  if (status === "cancelled" || status === "completed_no_delta") {
    return warningChipSx;
  }

  return neutralChipSx;
}

// Returns the border color for a persisted run status.
function runStatusBorder(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]): string {
  if (status === "completed") {
    return "rgba(45, 212, 191, 0.32)";
  }
  if (status === "failed") {
    return "rgba(248, 113, 113, 0.34)";
  }
  if (status === "queued" || status === "running") {
    return "rgba(34, 211, 238, 0.28)";
  }

  return "rgba(245, 158, 11, 0.28)";
}

// Returns the text color for a persisted run status.
function runStatusText(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]): string {
  if (status === "completed") {
    return "#5eead4";
  }
  if (status === "failed") {
    return "#fca5a5";
  }
  if (status === "queued" || status === "running") {
    return "#67e8f9";
  }

  return "#fcd34d";
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
} as const;

const subtlePanelSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 2,
  p: 1.5
} as const;

const nestedPanelSx = {
  background: "rgba(2, 6, 23, 0.24)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 1.5,
  p: 1.25
} as const;

const noticePanelSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(34, 211, 238, 0.18)",
  borderRadius: 1.5,
  color: "text.secondary",
  fontSize: "0.8rem",
  lineHeight: 1.6,
  p: 1.25
} as const;

const panelEyebrowSx = {
  color: "#8a93a8",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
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

const errorChipSx = {
  bgcolor: "rgba(248, 113, 113, 0.15)",
  color: "#fca5a5"
} as const;

const neutralChipSx = {
  bgcolor: "rgba(148, 163, 184, 0.12)",
  color: "#cbd5e1"
} as const;

const purpleChipSx = {
  bgcolor: "rgba(168, 85, 247, 0.16)",
  color: "#d8b4fe"
} as const;

const amberChipSx = {
  bgcolor: "rgba(245, 158, 11, 0.16)",
  color: "#fcd34d"
} as const;
