// Client-rendered workspace Profile Build page backed by Product API read models.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  profileBuildDomainMetadataMap,
  profileBuildSectionStepNames,
  profileBuildRunConflictErrorCode,
  profileBuildRunLeaseExpiredErrorCode,
  profileBuildStepMetadataMap,
  profileBuildWorkerUnavailableErrorCode,
  type ProfileSection,
  type SourceBindingSummary,
  type TraceConsoleProfileBuildDomainProgress,
  type TraceConsoleProfileBuildExplainabilityResponse,
  type TraceConsoleProfileBuildStepView,
  type WorkspaceRole
} from "@persona-memory/contracts";
import { profileBuildStepSlug } from "../i18n/build-step-labels";
import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import { AppShell } from "../shell/AppShell";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { CollapsiblePanel } from "../shell/CollapsiblePanel";
import { collapsiblePanelStorageKey, readCollapsiblePanelExpanded, writeCollapsiblePanelExpanded } from "../shell/collapsible-panel-storage";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
import { getTraceConsoleOverview } from "../trace/trace-console-client";
import {
  isProfileBuildRunQueuedOverdue,
  profileBuildTopLevelStepNames,
  selectAgentRunSummary,
  selectLatestProfileBuildRunId,
  selectResumableProfileBuildRunId,
  selectRunFailureCode,
  selectSectionStatus,
  shouldPollProfileBuildRun,
  summarizeSectionStepProgress
} from "./profile-build-explainability";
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
  workspaceId?: string | undefined;
}

type ProfileBuildMutationKind = "idle" | "starting";
type ProfileBuildRunDetailState =
  | { status: "idle" }
  | { status: "loading"; profileBuildRunId: string }
  | { status: "ready"; detail: TraceConsoleProfileBuildExplainabilityResponse }
  | (ProfileBuildApiErrorState & { profileBuildRunId: string });
type TimelineStepStatus = TraceConsoleProfileBuildStepView["status"] | "not_available";
type TimelineStepRow = Omit<TraceConsoleProfileBuildStepView, "children" | "hasPersistedRow" | "outputSummary" | "status"> & {
  children?: TimelineStepRow[] | undefined;
  hasPersistedRow?: boolean;
  outputSummary?: Record<string, unknown>;
  status: TimelineStepStatus;
};
type DomainProgressStatus = TraceConsoleProfileBuildDomainProgress["status"] | "not_available";
type DomainProgressRow = Omit<TraceConsoleProfileBuildDomainProgress, "candidateCount" | "rejectedCount" | "status" | "verifiedCount"> & {
  candidateCount?: number;
  rejectedCount?: number;
  status: DomainProgressStatus;
  verifiedCount?: number;
};

// Returns whether the persisted run detail proves an in-flight (queued/running) build. The loading
// intermediate state deliberately does not count toward this: it is a millisecond-scale window, and
// the backend 409 conflict plus the automatic run takeover cover any duplicate trigger during it.
export function hasInFlightProfileBuildRun(runDetailState: ProfileBuildRunDetailState): boolean {
  return runDetailState.status === "ready" && shouldPollProfileBuildRun(runDetailState.detail.run.status);
}

// Owns the persisted run-detail poll loop plus the mount-restore of this workspace's newest run.
//
// pollGeneration is the 089 deadlock fix. The 409 takeover path adopts the run the backend is already
// tracking, which is usually the SAME run this browser already made active; `setActiveRunId(sameId)` is
// a same-value update React bails out of, so the poll effect (keyed on activeRunId) never re-runs and
// the page is stranded on the "loading" banner with zero further requests until a manual reload. Bumping
// a monotonic generation counter on every reconnect changes the effect deps, so React tears down and
// re-runs the poll effect even when the adopted run id is unchanged, restarting polling. The bump is
// applied to every reconnect (409 takeover and fresh start alike) for symmetry: a fresh start hands back
// a new run id that already differs, so its bump is a harmless no-op that keeps one reconnect entry point
// instead of two subtly different ones.
export function useProfileBuildRunPolling(workspaceId: string): {
  reconnectRun(profileBuildRunId: string): void;
  runDetailState: ProfileBuildRunDetailState;
} {
  const [activeRunId, setActiveRunId] = useState<string>();
  const [pollGeneration, setPollGeneration] = useState(0);
  const [runDetailState, setRunDetailState] = useState<ProfileBuildRunDetailState>({ status: "idle" });

  // Adopts a run as server truth, resets the detail to loading, and bumps the poll generation so the
  // poll effect restarts even when profileBuildRunId equals the currently active run (the 409 takeover
  // deadlock). Used by both the 409 conflict takeover and the fresh-start success path.
  const reconnectRun = useCallback((profileBuildRunId: string): void => {
    setActiveRunId(profileBuildRunId);
    setRunDetailState({ status: "loading", profileBuildRunId });
    setPollGeneration((generation) => generation + 1);
  }, []);

  // Restores the newest run for this workspace on mount, regardless of status (D3): a terminal run is
  // rendered read-only and the poller stops after one fetch, while a queued/running run resumes
  // polling. Non-clobbering (current ?? latest) so a run this browser session just started via
  // reconnectRun is never overwritten by an older latest run (088 mount-restore semantics).
  useEffect(() => {
    let cancelled = false;
    void getTraceConsoleOverview(workspaceId, { limit: 1 }).then((result) => {
      if (cancelled || result.status !== "ready") {
        return;
      }
      const latestRunId = selectLatestProfileBuildRunId(result.data.profileBuilds);
      if (latestRunId === undefined) {
        return;
      }
      setActiveRunId((current) => current ?? latestRunId);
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
    // pollGeneration is intentionally a dep so a same-value activeRunId reconnect (409 takeover) still
    // tears down and restarts this effect; see the useProfileBuildRunPolling header for the deadlock.
  }, [activeRunId, workspaceId, pollGeneration]);

  return { reconnectRun, runDetailState };
}

// Renders the stateful Profile Build page inside the workspace shell.
export function ProfileBuildPage({ workspaceId }: ProfileBuildPageProps): ReactNode {
  const { t } = useTranslation("profile");
  const [viewState, setViewState] = useState<ProfileBuildViewState>({ status: "loading" });
  const [mutationKind, setMutationKind] = useState<ProfileBuildMutationKind>("idle");
  const [actionError, setActionError] = useState<ProfileBuildApiErrorState>();
  const [startConflictRunId, setStartConflictRunId] = useState<string>();
  // Synchronous single-flight latch: two clicks fired in the same frame both read the stale
  // mutationKind/runDetailState from their closures, but the ref flips before the second one runs.
  const startInFlightRef = useRef(false);
  const { reconnectRun, runDetailState } = useProfileBuildRunPolling(workspaceId);

  // Resolves the run already queued/running for this workspace (newest-first), or undefined. Used by
  // the 409 conflict path to trust the same server-owned run truth (086 takeover semantics).
  const resolveInFlightRunId = useCallback(async (): Promise<string | undefined> => {
    const result = await getTraceConsoleOverview(workspaceId, { limit: 1 });
    if (result.status !== "ready") {
      return undefined;
    }

    return selectResumableProfileBuildRunId(result.data.profileBuilds);
  }, [workspaceId]);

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

    // Single-flight guard: reject same-frame double clicks (ref), an already-running mutation, and a
    // build already queued/running for this workspace (server truth) before touching the API.
    if (startInFlightRef.current || mutationKind !== "idle" || hasInFlightProfileBuildRun(runDetailState)) {
      return;
    }

    const request = buildDefaultProfileBuildRequest(viewState.sources, viewState.roles);
    if (request === undefined) {
      return;
    }

    startInFlightRef.current = true;
    setMutationKind("starting");
    setActionError(undefined);
    setStartConflictRunId(undefined);

    try {
      const result = await startProfileBuild(workspaceId, request);
      if (isProfileBuildApiErrorState(result)) {
        if (result.statusCode === 409 && result.errorCode === profileBuildRunConflictErrorCode) {
          // The backend rejected a duplicate trigger. Adopt the run it is already tracking as server
          // truth (override, unlike the mount resume path's non-clobber semantics) and reconnect
          // polling to it. If the run has already terminated (rare race), fall back to the error.
          const runId = await resolveInFlightRunId();
          if (runId !== undefined) {
            reconnectRun(runId);
            setStartConflictRunId(runId);
            return;
          }
        }

        setActionError(result);
        return;
      }

      reconnectRun(result.run.id);
    } finally {
      startInFlightRef.current = false;
      setMutationKind("idle");
    }
  }

  return (
    <AppShell activeRoute="profileBuild" workspaceId={workspaceId}>
      <PageScrollShell
        banner={
          actionError === undefined && startConflictRunId === undefined ? undefined : (
            <Stack spacing={2} sx={{ mt: 2 }}>
              {startConflictRunId === undefined ? null : (
                <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.28)" }}>
                  <Alert severity="info" sx={{ bgcolor: "transparent" }}>
                    {t("build.run.conflictResumed")}
                  </Alert>
                </Box>
              )}
              {actionError === undefined ? null : <ProfileBuildActionErrorBanner actionError={actionError} />}
            </Stack>
          )
        }
        header={
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            {t("common:nav.profileBuild")}
          </Typography>
        }
        screenLabel={t("common:nav.profileBuild")}
        widthMode="workspace"
      >
        <ProfileBuildContent
          isStarting={mutationKind === "starting"}
          onStartBuild={() => {
            void handleStartBuild();
          }}
          runDetailState={runDetailState}
          state={viewState}
          workspaceId={workspaceId}
        />
      </PageScrollShell>
    </AppShell>
  );
}

// Narrows Profile Build client results to typed API error states.
function isProfileBuildApiErrorState(
  result: ProfileBuildRunDetailResult | StartProfileBuildResult
): result is ProfileBuildApiErrorState {
  return "status" in result && result.status === "error";
}

// Renders the Profile Build start-mutation error banner, localizing the worker-unavailable HTTP 503
// rejection (the health gate raised when no fresh worker heartbeat covers the queue) to a build-
// service-down explanation; every other typed error keeps its server-provided message.
export function ProfileBuildActionErrorBanner({ actionError }: { actionError: ProfileBuildApiErrorState }): ReactNode {
  const { t } = useTranslation("profile");
  const message =
    actionError.errorCode === profileBuildWorkerUnavailableErrorCode ? t("build.errors.workerUnavailable") : actionError.message;

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(248, 113, 113, 0.34)" }}>
      <Alert severity="error" sx={{ bgcolor: "transparent" }}>
        <Typography component="p" sx={{ fontWeight: 800 }}>
          {actionError.errorCode}
        </Typography>
        <Typography component="p">{message}</Typography>
      </Alert>
    </Box>
  );
}

// Renders loading, error, empty, and data-ready Profile Build states.
export function ProfileBuildContent({
  state,
  runDetailState,
  isStarting,
  onStartBuild,
  expandListsForServerRender = false,
  workspaceId = "server-render"
}: ProfileBuildContentProps): ReactNode {
  const { t } = useTranslation("profile");
  if (state.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, mt: 3 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography>{t("build.loadingScope")}</Typography>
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
  expandListsForServerRender = false,
  workspaceId
}: {
  expandListsForServerRender?: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  runDetailState: ProfileBuildRunDetailState;
  state: ProfileBuildReadyState;
  workspaceId: string;
}): ReactNode {
  const { t } = useTranslation("profile");
  const processedSources = useMemo(() => selectProcessedSources(state.sources), [state.sources]);
  const unavailableProcessedSources = useMemo(() => selectUnavailableProcessedSources(state.sources), [state.sources]);
  const targetRoles = useMemo(() => selectRolesByProfileClass(state.roles, "target"), [state.roles]);
  const contextRoles = useMemo(() => selectRolesByProfileClass(state.roles, "context"), [state.roles]);
  const canStart = buildDefaultProfileBuildRequest(state.sources, state.roles) !== undefined;
  const runDetail = runDetailState.status === "ready" ? runDetailState.detail : undefined;
  const inFlight = hasInFlightProfileBuildRun(runDetailState);
  const forceExpanded = isStarting || !canStart || inFlight || runDetailState.status === "loading" || runDetailState.status === "error";
  const collapseKey = collapsiblePanelStorageKey("profile-build", workspaceId, "readiness-scope");
  const [storedExpanded, setStoredExpanded] = useState(true);
  const expanded = forceExpanded || storedExpanded;

  useEffect(() => {
    const stored = readCollapsiblePanelExpanded(collapseKey);
    if (stored !== undefined) {
      setStoredExpanded(stored);
    }
  }, [collapseKey]);

  function toggleReadinessScope(): void {
    setStoredExpanded((previous) => {
      const next = !previous;
      writeCollapsiblePanelExpanded(collapseKey, next);
      return next;
    });
  }

  return (
    <Stack spacing={2.25} sx={{ height: { xs: "auto", lg: "100%" }, minHeight: 0, overflow: { xs: "visible", lg: "hidden" } }}>
      <CollapsiblePanel
        actions={<ProfileBuildStartButton canStart={canStart} inFlight={inFlight} isStarting={isStarting} onStartBuild={onStartBuild} />}
        bodySx={{ pt: 1.5 }}
        contentId="profile-build-readiness-scope-content"
        expanded={expanded}
        onToggle={toggleReadinessScope}
        shellSx={{ borderColor: canStart ? "rgba(34, 211, 238, 0.34)" : "rgba(245, 158, 11, 0.30)" }}
        summary={
          <>
            <Typography component="span" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
              {canStart ? t("build.readiness.statusReady") : t("build.readiness.statusBlocked")}
            </Typography>
            <Typography component="span" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
              {t("build.readiness.summary", { contexts: contextRoles.length, sources: processedSources.length, targets: targetRoles.length })}
            </Typography>
            {canStart ? null : (
              <Typography component="span" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
                {t("build.run.startBlocked")}
              </Typography>
            )}
          </>
        }
        title={t("build.readiness.title")}
        titleSx={panelEyebrowSx}
        titleTestId="build-readiness-title"
      >
        <Box
          data-container-query-min-width="1040"
          data-testid="profile-build-summary-layout"
          sx={{ display: "grid", gap: 2.25, gridTemplateColumns: "minmax(0, 1fr)", "@container (min-width: 1040px)": { gridTemplateColumns: "minmax(0, 1fr) 320px" } }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <BuildReadinessCard
              contextRoleCount={contextRoles.length}
              embedded
              processedSourceCount={processedSources.length}
              showTitle={false}
              targetRoleCount={targetRoles.length}
              totalSourceCount={state.sources.length}
              unavailableProcessedSourceCount={unavailableProcessedSources.length}
            />
          </Box>
          <Box sx={{ flexShrink: 0, width: { xs: "auto", lg: 320 } }}>
            <TargetScopeStrip contextRoles={contextRoles} embedded targetRoles={targetRoles} />
          </Box>
        </Box>
      </CollapsiblePanel>

      <Box
        data-container-query-min-width="1040"
        data-testid="profile-build-workspace-layout"
        sx={{
          display: "grid",
          flex: { lg: 1 },
          gap: 2.25,
          gridTemplateAreas: '"side" "primary"',
          gridTemplateColumns: "minmax(0, 1fr)",
          minHeight: 0,
          overflowY: { lg: "auto" },
          "@container (min-width: 1040px)": {
            gridTemplateAreas: '"primary side"',
            gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)",
            height: "100%",
            overflowY: "hidden"
          }
        }}
      >
        <Box sx={{ gridArea: "primary", minHeight: 0, "@container (min-width: 1040px)": { height: "100%" } }}>
          <ScrollFillPane as="stack" dataTestId="profile-build-primary-column" spacing={2.25}>
            <ProfileBuildDomainProgressCards domainProgress={runDetail?.domainProgress} />
            <ProfileBuildSteps expandListsForServerRender={expandListsForServerRender} steps={runDetail?.stepViews} />
          </ScrollFillPane>
        </Box>
        <Box sx={{ gridArea: "side", minHeight: 0, "@container (min-width: 1040px)": { height: "100%" } }}>
          <ScrollFillPane as="stack" dataTestId="profile-build-side-column" spacing={2.25}>
            <ProfileBuildActionCard runDetailState={runDetailState} />
            <ProfileBuildScopeCard
              contextRoles={contextRoles}
              expandListsForServerRender={expandListsForServerRender}
              processedSources={processedSources}
              targetRoles={targetRoles}
              unavailableProcessedSourceCount={unavailableProcessedSources.length}
            />
          </ScrollFillPane>
        </Box>
      </Box>
    </Stack>
  );
}

// Renders the target and context role scope selected by Product API read models.
function TargetScopeStrip({
  targetRoles,
  contextRoles,
  embedded = false
}: {
  contextRoles: WorkspaceRole[];
  embedded?: boolean;
  targetRoles: WorkspaceRole[];
}): ReactNode {
  const { t } = useTranslation("profile");
  return (
    <Box
      data-testid="target-scope-card"
      sx={{
        ...(embedded ? { background: "transparent", border: 0, borderRadius: 0, boxShadow: "none", p: 0 } : glassPanelSx),
        borderColor: embedded ? "transparent" : "rgba(168, 85, 247, 0.28)",
        display: "flex",
        height: "100%",
        p: { xs: 1.6, md: 1.8 }
      }}
    >
      <Stack spacing={1.1} sx={{ flex: 1, minWidth: 0 }}>
        <Box>
          <Typography data-testid="build-scope-strip-title" sx={panelEyebrowSx}>{t("build.people.title")}</Typography>
        </Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{ flexWrap: "wrap", gap: 1, maxHeight: { xs: 320, lg: 96 }, overflowY: "auto" }}
        >
          {targetRoles.length === 0 ? (
            <Chip label={t("build.people.noTarget")} size="small" sx={warningChipSx} />
          ) : (
            targetRoles.map((role) => <RoleScopeChip key={role.id} role={role} />)
          )}
          {contextRoles.length === 0 ? (
            <Chip label={t("build.people.noContext")} size="small" sx={neutralChipSx} />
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
  targetRoleCount,
  contextRoleCount,
  unavailableProcessedSourceCount,
  embedded = false,
  showTitle = true
}: {
  contextRoleCount: number;
  embedded?: boolean;
  processedSourceCount: number;
  showTitle?: boolean;
  targetRoleCount: number;
  totalSourceCount: number;
  unavailableProcessedSourceCount: number;
}): ReactNode {
  const { t } = useTranslation("profile");
  const bindingReady = processedSourceCount > 0;
  // Bindings were confirmed and committed, then archived with their source when retention consumed the
  // only processed source. Show a neutral archived fact (not the "bind speakers first" action) so the
  // fact stops misreporting unbound speakers; readyToQueue still blocks on the missing buildable source.
  const bindingArchived = !bindingReady && unavailableProcessedSourceCount > 0;
  const targetReady = targetRoleCount > 0;
  const readyToQueue = bindingReady && targetReady;

  return (
    <Box
      data-testid="build-readiness-card"
      sx={{
        ...(embedded ? { background: "transparent", border: 0, borderRadius: 0, boxShadow: "none", p: 0 } : glassPanelSx),
        borderColor: embedded ? "transparent" : readyToQueue ? "rgba(34, 211, 238, 0.34)" : "rgba(245, 158, 11, 0.30)",
        height: "100%",
        p: { xs: 1.6, md: 1.8 }
      }}
    >
      <Stack spacing={1.2}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          {showTitle ? (
            <Typography component="h2" data-testid="build-readiness-title" sx={panelEyebrowSx}>
              {t("build.readiness.title")}
            </Typography>
          ) : null}
          <Chip label={readyToQueue ? t("build.readiness.statusReady") : t("build.readiness.statusBlocked")} size="small" sx={readyToQueue ? successChipSx : warningChipSx} />
        </Box>
        <Grid container spacing={1.2}>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact
              label={t("build.readiness.sourceLabel")}
              tone={processedSourceCount > 0 ? "success" : "warning"}
              value={t("build.readiness.sourceValue", { buildable: processedSourceCount, total: totalSourceCount })}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact
              label={t("build.readiness.bindingLabel")}
              tone={bindingReady ? "success" : bindingArchived ? "info" : "warning"}
              value={
                bindingReady
                  ? t("build.readiness.bindingReady")
                  : bindingArchived
                    ? t("build.readiness.bindingArchived")
                    : t("build.readiness.bindingBlocked")
              }
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact
              label={t("build.readiness.targetLabel")}
              tone={targetReady ? "success" : "warning"}
              value={t(targetRoleCount === 1 ? "build.readiness.targetValue_one" : "build.readiness.targetValue_other", { count: targetRoleCount })}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <ReadinessFact label={t("build.readiness.contextLabel")} tone="info" value={t("build.readiness.contextValue", { count: contextRoleCount })} />
          </Grid>
        </Grid>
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
  unavailableProcessedSourceCount,
  expandListsForServerRender = false
}: {
  contextRoles: WorkspaceRole[];
  expandListsForServerRender?: boolean;
  processedSources: SourceBindingSummary[];
  targetRoles: WorkspaceRole[];
  unavailableProcessedSourceCount: number;
}): ReactNode {
  const { t } = useTranslation("profile");
  const newestProcessedSource = selectNewestProcessedSource(processedSources);
  // No buildable source but processed history exists: retention consumed the source content after a
  // prior build. Explain that state (moved out of the run card) instead of the never-processed prompt.
  const sourcesConsumed = newestProcessedSource === undefined && unavailableProcessedSourceCount > 0;

  return (
    <Box sx={{ ...glassPanelSx, p: { xs: 2, md: 2.25 } }}>
      <Stack spacing={2}>
        <Typography component="h2" data-testid="build-scope-card-title" sx={panelEyebrowSx}>
          {t("build.scope.title")}
        </Typography>

        <Stack spacing={1}>
          <Typography sx={{ color: "#c7cede", fontSize: "0.78rem", fontWeight: 900 }}>{t("build.scope.processedSourcesTitle")}</Typography>
          {newestProcessedSource === undefined ? (
            <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)" }}>
              {sourcesConsumed
                ? t("build.scope.processedSourcesConsumed", { count: unavailableProcessedSourceCount })
                : t("build.scope.processedSourcesEmpty")}
            </Box>
          ) : (
            <ExpandableListSection
              count={processedSources.length}
              dialogTitle={t("build.scope.processedSourcesTitle")}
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
          emptyLabel={t("build.scope.targetPeopleEmpty")}
          items={targetRoles}
          renderItem={(role) => (
            <RoleScopeItem key={role.id} role={role} />
          )}
          title={t("build.scope.targetPeopleTitle")}
          variant="target"
        />

        <ScopeSection
          emptyLabel={t("build.scope.contextPeopleEmpty")}
          items={contextRoles}
          renderItem={(role) => (
            <RoleScopeItem key={role.id} role={role} />
          )}
          title={t("build.scope.contextPeopleTitle")}
          variant="context"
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
  renderItem,
  variant
}: {
  emptyLabel: string;
  items: TItem[];
  renderItem(item: TItem): ReactNode;
  title: string;
  variant: "target" | "context";
}): ReactNode {
  return (
    <Stack spacing={1}>
      <Typography sx={{ color: "#c7cede", fontSize: "0.78rem", fontWeight: 900 }}>{title}</Typography>
      {items.length === 0 ? (
        <Box sx={{ ...noticePanelSx, borderColor: variant === "context" ? "rgba(34, 211, 238, 0.20)" : "rgba(245, 158, 11, 0.28)" }}>{emptyLabel}</Box>
      ) : (
        <BoundedScrollPane dataTestId={`profile-build-scope-${variant}`} maxHeight={240}>
          <Stack spacing={1}>{items.map((item) => renderItem(item))}</Stack>
        </BoundedScrollPane>
      )}
    </Stack>
  );
}

// Renders one processed source included in the build scope.
function SourceScopeItem({ source }: { source: SourceBindingSummary }): ReactNode {
  const { t } = useTranslation("profile");
  return (
    <Box sx={subtlePanelSx}>
      <Stack spacing={1}>
        <Box sx={{ alignItems: "flex-start", display: "flex", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? t("build.scope.sourceUntitled")}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              {t("build.scope.sourceImported", { date: formatLocalDateTime(source.createdAt) })}
            </Typography>
          </Stack>
          <Chip label={source.bindingStatus} size="small" sx={successChipSx} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip
            label={t("build.scope.sourceSpeakers", { confirmed: source.confirmedBindingCount, total: source.speakerCount })}
            size="small"
            sx={neutralChipSx}
          />
          <Chip label={t("build.scope.sourceMessages", { count: source.canonicalMessageCount })} size="small" sx={neutralChipSx} />
          <Chip label={source.lifecycleStatus} size="small" sx={neutralChipSx} />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders one target or context role included in the build scope.
function RoleScopeItem({ role }: { role: WorkspaceRole }): ReactNode {
  const { t } = useTranslation("profile");
  return (
    <Box sx={subtlePanelSx}>
      <Stack spacing={0.75}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1 }}>
          <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{role.displayName}</Typography>
          <Chip label={role.profileClass} size="small" sx={role.profileClass === "target" ? purpleChipSx : amberChipSx} />
        </Box>
        <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
          {role.note.length === 0 ? t("build.scope.roleNoNote") : role.note}
        </Typography>
      </Stack>
    </Box>
  );
}

// Renders the action state and the latest queued run returned by the API.
function ProfileBuildActionCard({ runDetailState }: { runDetailState: ProfileBuildRunDetailState }): ReactNode {
  const { t } = useTranslation("profile");
  const inFlight = hasInFlightProfileBuildRun(runDetailState);
  return (
    <Box sx={{ ...glassPanelSx, p: { xs: 2, md: 2.25 } }}>
      <Stack spacing={1.75}>
        <Typography component="h2" data-testid="build-run-title" sx={panelEyebrowSx}>
          {t("build.run.title")}
        </Typography>
        {inFlight ? <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)" }}>{t("build.run.inFlightBlocked")}</Box> : null}
        {renderRunDetailState(t, runDetailState)}
      </Stack>
    </Box>
  );
}

// Keeps the single write action outside the collapsible body, so blocked/running states cannot hide it.
function ProfileBuildStartButton({
  canStart,
  inFlight,
  isStarting,
  onStartBuild
}: {
  canStart: boolean;
  inFlight: boolean;
  isStarting: boolean;
  onStartBuild(): void;
}): ReactNode {
  const { t } = useTranslation("profile");
  return (
    <Button data-testid="profile-build-start-action" disabled={!canStart || isStarting || inFlight} endIcon={<ArrowForwardIcon />} onClick={onStartBuild} size="small" variant="contained">
      {isStarting ? t("build.run.starting") : t("build.run.start")}
    </Button>
  );
}

// Renders the latest Profile Build run status without inventing run truth.
function renderRunDetailState(t: TFunction<"profile">, runDetailState: ProfileBuildRunDetailState): ReactNode {
  if (runDetailState.status === "idle") {
    return <Box sx={noticePanelSx}>{t("build.run.noneStarted")}</Box>;
  }

  if (runDetailState.status === "loading") {
    return <Box sx={noticePanelSx}>{t("build.run.loadingPersisted")}</Box>;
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

// Renders user-facing status copy for the persisted build run status. A queued run that has waited
// for worker execution past the client threshold (D8: age from server createdAt vs local now, re-
// evaluated on every 2s poll re-render — no extra timer) switches to an amber warning state; a failed
// run swaps in lifecycle-specific guidance when its resultSummary.failureCode names one of the
// watchdog/lease outcomes.
function BuildRunOutcomeBanner({ detail }: { detail: TraceConsoleProfileBuildExplainabilityResponse }): ReactNode {
  const { t } = useTranslation("profile");
  const { run } = detail;
  const copyByStatus: Record<TraceConsoleProfileBuildExplainabilityResponse["run"]["status"], { title: string; body: string }> = {
    queued: { title: t("build.outcome.queuedTitle"), body: t("build.outcome.queuedBody") },
    running: { title: t("build.outcome.runningTitle"), body: t("build.outcome.runningBody") },
    completed: { title: t("build.outcome.completedTitle"), body: t("build.outcome.completedBody") },
    completed_no_delta: { title: t("build.outcome.noDeltaTitle"), body: t("build.outcome.noDeltaBody") },
    completed_partial: { title: t("build.outcome.partialTitle"), body: t("build.outcome.partialBody") },
    failed: { title: t("build.outcome.failedTitle"), body: selectFailedOutcomeBody(t, selectRunFailureCode(run.resultSummary)) },
    cancelled: { title: t("build.outcome.cancelledTitle"), body: t("build.outcome.cancelledBody") }
  };
  const isQueuedOverdue = run.status === "queued" && isProfileBuildRunQueuedOverdue(run.createdAt, Date.now());
  const copy = isQueuedOverdue
    ? { title: t("build.outcome.queuedOverdueTitle"), body: t("build.outcome.queuedOverdueBody") }
    : copyByStatus[run.status];
  const borderColor = isQueuedOverdue ? "rgba(245, 158, 11, 0.28)" : runStatusBorder(run.status);
  const color = isQueuedOverdue ? "#fcd34d" : runStatusText(run.status);

  return (
    <Box sx={{ ...noticePanelSx, borderColor, color }}>
      <Typography component="p" sx={{ fontWeight: 800 }}>
        {copy.title}
      </Typography>
      <Typography component="p">{copy.body}</Typography>
    </Box>
  );
}

// Selects the failed-run body copy, swapping in lifecycle-specific guidance for the worker-unavailable
// (queued watchdog) and lease-expired (zombie running reclaim) failure codes; other codes keep the
// generic redacted-summary body.
function selectFailedOutcomeBody(t: TFunction<"profile">, failureCode: string | undefined): string {
  if (failureCode === profileBuildWorkerUnavailableErrorCode) {
    return t("build.outcome.failedWorkerUnavailableBody");
  }
  if (failureCode === profileBuildRunLeaseExpiredErrorCode) {
    return t("build.outcome.failedLeaseExpiredBody");
  }

  return t("build.outcome.failedBody");
}

// Renders the logical build steps (workflow steps plus the per-section extraction rollup and its
// five per-domain steps) with user-facing labels and explanations.
function ProfileBuildSteps({
  steps,
  expandListsForServerRender = false
}: {
  expandListsForServerRender?: boolean;
  steps: TraceConsoleProfileBuildStepView[] | undefined;
}): ReactNode {
  const { t } = useTranslation("profile");
  const rows: TimelineStepRow[] = steps ?? buildUnavailableStepRows();
  // Flatten (parent followed by its section children, contract order) for the collapsed count chip and
  // the current-step selector, so the collapsed teaser can be a section sub-step, not just a top row.
  const flatRows = flattenTimelineStepRows(rows);
  const currentStep = selectCurrentStepRow(flatRows);

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.30)" }}>
      <Stack spacing={1.6}>
        <Typography component="h2" data-testid="build-timeline-title" sx={panelEyebrowSx}>
          {t("build.timeline.title")}
        </Typography>
        <ExpandableListSection
          count={flatRows.length}
          dialogTitle={t("build.timeline.title")}
          disablePortalForServerRender={expandListsForServerRender}
          expandLabel={t("build.timeline.expandAll")}
          initialExpanded={expandListsForServerRender}
          latest={currentStep === undefined ? null : <ProfileBuildStepRow step={currentStep} />}
        >
          <Stack spacing={0}>
            {rows.map((step) => (
              <ProfileBuildTimelineEntry key={step.stepName} step={step} />
            ))}
          </Stack>
        </ExpandableListSection>
      </Stack>
    </Box>
  );
}

// Flattens the nested timeline rows into parent-then-children order (contract order) for count and
// current-step selection, without mutating the tree used for rendering.
function flattenTimelineStepRows(rows: readonly TimelineStepRow[]): TimelineStepRow[] {
  return rows.flatMap((row) => (row.children === undefined ? [row] : [row, ...row.children]));
}

// Renders one top-level timeline entry: a plain step row, or a collapsible rollup with its section
// children indented beneath it when the step carries `children` (the extract_profile_patch rollup).
function ProfileBuildTimelineEntry({ step }: { step: TimelineStepRow }): ReactNode {
  if (step.children === undefined || step.children.length === 0) {
    return <ProfileBuildStepRow step={step} />;
  }

  return <ProfileBuildSectionStepGroup childRows={step.children} step={step} />;
}

// Renders a rollup step row (with an n/5 progress chip and a fold toggle) plus its indented, collapsible
// section sub-steps. Folding is view-only state; it adds no write control and defaults to expanded.
function ProfileBuildSectionStepGroup({ childRows, step }: { childRows: TimelineStepRow[]; step: TimelineStepRow }): ReactNode {
  const { t } = useTranslation("profile");
  const [expanded, setExpanded] = useState(true);
  const { completed, total } = summarizeSectionStepProgress(childRows);

  return (
    <Box>
      <ProfileBuildStepRow
        progressChip={
          <Chip label={t("build.timeline.sectionProgress", { completed, total })} size="small" sx={infoChipSx} />
        }
        step={step}
        toggle={
          <Box
            aria-expanded={expanded}
            aria-label={t("build.timeline.toggleSections")}
            component="button"
            onClick={() => {
              setExpanded((previous) => !previous);
            }}
            sx={sectionToggleSx}
            type="button"
          >
            {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
          </Box>
        }
      />
      <Collapse in={expanded}>
        <Box sx={{ pl: 2.3 }}>
          {childRows.map((child) => (
            <ProfileBuildStepRow isChild key={child.stepName} step={child} />
          ))}
        </Box>
      </Collapse>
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

// Renders one Mission Control timeline step row. `progressChip` shows the rollup's n/5 progress and
// `toggle` the fold control on a parent row; `isChild` tags nested section sub-step rows for tests.
function ProfileBuildStepRow({
  step,
  isChild = false,
  progressChip,
  toggle
}: {
  isChild?: boolean;
  progressChip?: ReactNode;
  step: TimelineStepRow;
  toggle?: ReactNode;
}): ReactNode {
  const { t } = useTranslation("profile");
  const stepSlug = profileBuildStepSlug[step.stepName];
  const stepLabel = stepSlug ? t(`common:buildStep.${stepSlug}.label`) : step.label;
  const stepDescription = stepSlug ? t(`common:buildStep.${stepSlug}.description`) : step.description;
  return (
    <Box
      data-testid={isChild ? "build-step-child-row" : undefined}
      sx={{ borderLeft: "2px solid rgba(255, 255, 255, 0.10)", pb: 2, pl: 2.3, position: "relative" }}
    >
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
          <Box sx={{ alignItems: "center", display: "flex", gap: 0.5, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{stepLabel}</Typography>
            {toggle}
          </Box>
          <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {progressChip}
            <StepStatusChip status={step.status} />
          </Box>
        </Box>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }} variant="body2">
          {stepDescription}
        </Typography>
        {step.status === "not_available" ? (
          <Typography sx={{ color: "#8a93a8" }} variant="body2">
            {t("build.timeline.notAvailable")}
          </Typography>
        ) : null}
        {step.status === "not_started" || (step.status === "queued" && step.startedAt === undefined) ? (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            {t("build.timeline.notStarted")}
          </Typography>
        ) : null}
        {step.stepName === "extract_profile_patch" && step.status === "running" ? (
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            {t("build.timeline.extractingRunning")}
          </Typography>
        ) : null}
        {renderStepAgentRunLine(t, step.outputSummary)}
        {step.startedAt === undefined ? null : <BuildRunField label={t("build.run.fieldStartedAt")} value={formatLocalDateTime(step.startedAt)} />}
        {step.status === "running" && step.startedAt !== undefined ? <RunningStepElapsed startedAt={step.startedAt} /> : null}
        {step.finishedAt === undefined ? null : <BuildRunField label={t("build.run.fieldFinishedAt")} value={formatLocalDateTime(step.finishedAt)} />}
        {step.errorSummary === undefined ? null : <BuildRunField label={t("build.run.fieldRedactedError")} value={JSON.stringify(step.errorSummary)} />}
      </Stack>
    </Box>
  );
}

// Renders the per-section extraction agent-runtime chips (strategy, rounds, stop reason, and the
// distinct-tone fallback/section-status fields) for a persisted section step; renders nothing for
// steps that carry no agentRunSummary so the pre-B4 and skeleton timeline rows stay unchanged.
function renderStepAgentRunLine(t: TFunction<"profile">, outputSummary: Record<string, unknown> | undefined): ReactNode {
  if (outputSummary === undefined) {
    return null;
  }

  const summary = selectAgentRunSummary(outputSummary);
  if (summary === undefined) {
    return null;
  }

  const sectionStatus = selectSectionStatus(outputSummary);

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
      <Chip label={summary.strategy} size="small" sx={summary.strategy === "langchain" ? infoChipSx : neutralChipSx} />
      <Chip label={t("build.timeline.agentRounds", { count: summary.rounds })} size="small" sx={neutralChipSx} />
      <Chip label={t("build.timeline.agentStop", { value: summary.stopReason })} size="small" sx={neutralChipSx} />
      {sectionStatus === undefined ? null : <Chip label={sectionStatus} size="small" sx={buildSectionStatusChipSx(sectionStatus)} />}
      {summary.fallbackReason === undefined ? null : (
        <Chip label={t("build.timeline.agentFallback", { value: summary.fallbackReason })} size="small" sx={warningChipSx} />
      )}
      {summary.noEvidenceReasonRedactions === undefined ? null : (
        <Chip label={t("build.timeline.agentRedactions", { count: summary.noEvidenceReasonRedactions })} size="small" sx={warningChipSx} />
      )}
    </Box>
  );
}

// Maps a persisted per-section extraction status to page chip colors (failed_* reads as an error tone).
function buildSectionStatusChipSx(sectionStatus: string) {
  if (sectionStatus === "extracted") {
    return successChipSx;
  }
  if (sectionStatus.startsWith("failed")) {
    return errorChipSx;
  }
  if (sectionStatus === "empty_no_evidence") {
    return warningChipSx;
  }

  return neutralChipSx;
}

// Renders five-domain progress without inventing extraction results.
function ProfileBuildDomainProgressCards({
  domainProgress
}: {
  domainProgress: TraceConsoleProfileBuildDomainProgress[] | undefined;
}): ReactNode {
  const { t } = useTranslation("profile");
  const rows: DomainProgressRow[] = domainProgress ?? buildUnavailableDomainRows();

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(168, 85, 247, 0.28)" }}>
      <Stack spacing={1.6}>
        <Typography component="h2" data-testid="build-domains-title" sx={panelEyebrowSx}>
          {t("build.extraction.title")}
        </Typography>
        <Stack spacing={1.25}>
          {rows.map((domain) => (
            <Box key={domain.section} sx={subtlePanelSx}>
              <Stack spacing={0.75}>
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  spacing={{ xs: 1, sm: 1.75 }}
                  sx={{ alignItems: { xs: "flex-start", sm: "center" } }}
                >
                  <Typography sx={{ flexShrink: 0, fontWeight: 900, minWidth: { sm: 148 } }}>
                    {profileDomainDisplayLabel(t, domain.section)}
                  </Typography>
                  <Box sx={{ display: "flex", flex: 1, flexWrap: "wrap", gap: 1.5 }}>
                    <MetricBlock label={t("build.extraction.candidates")} value={formatDomainMetric(domain.candidateCount)} />
                    <MetricBlock label={t("build.extraction.accepted")} value={formatDomainMetric(domain.verifiedCount)} tone="success" />
                    <MetricBlock label={t("build.extraction.rejected")} value={formatDomainMetric(domain.rejectedCount)} tone="error" />
                  </Box>
                  <Chip
                    label={domainStatusLabel(t, domain.status)}
                    size="small"
                    sx={{ ...(domain.status === "recorded" ? successChipSx : neutralChipSx), flexShrink: 0 }}
                  />
                </Stack>
              </Stack>
            </Box>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}

// Renders one stable status chip for build steps.
function StepStatusChip({ status }: { status: TimelineStepStatus }): ReactNode {
  const { t } = useTranslation("profile");
  return <Chip label={stepStatusLabel(t, status)} size="small" sx={stepStatusChipSx(status)} />;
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

// Returns the user-facing display label for a profile domain.
function profileDomainDisplayLabel(t: TFunction<"profile">, section: TraceConsoleProfileBuildDomainProgress["section"]): string {
  const slug: Record<TraceConsoleProfileBuildDomainProgress["section"], string> = {
    role_profile: "roleProfile",
    dialogue_style: "dialogueStyle",
    decision_action: "decisionAction",
    relationship_memory: "relationshipMemory",
    topic_memory: "topicMemory"
  };

  return t(`common:personaDomain.${slug[section]}`);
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

// Renders live elapsed time for a running step from a local clock; the 2s poll (not this timer)
// remains the source of truth for status transitions.
function RunningStepElapsed({ startedAt }: { startedAt: string }): ReactNode {
  const { t } = useTranslation("profile");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, []);

  return <BuildRunField label={t("build.run.fieldRunningFor")} value={formatElapsedSeconds(startedAt, now)} />;
}

// Formats elapsed time from an ISO start timestamp to a coarse, human-readable duration.
export function formatElapsedSeconds(startedAt: string, nowMs: number): string {
  const elapsedMs = Math.max(0, nowMs - new Date(startedAt).getTime());
  const totalSeconds = Math.floor(elapsedMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

// Builds canonical nested timeline rows for the pre-run empty state without claiming progress: seven
// top-level rows with the five section rows nested under the extract rollup, all not_available.
function buildUnavailableStepRows(): TimelineStepRow[] {
  const toRow = (stepName: (typeof profileBuildTopLevelStepNames)[number] | (typeof profileBuildSectionStepNames)[number]): TimelineStepRow => ({
    stepName,
    label: profileBuildStepMetadataMap[stepName].label,
    description: profileBuildStepMetadataMap[stepName].description,
    status: "not_available"
  });

  return profileBuildTopLevelStepNames.map((stepName) =>
    stepName === "extract_profile_patch"
      ? { ...toRow(stepName), children: profileBuildSectionStepNames.map((sectionStepName) => toRow(sectionStepName)) }
      : toRow(stepName)
  );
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
function domainStatusLabel(t: TFunction<"profile">, status: DomainProgressStatus): string {
  if (status === "not_available") {
    return t("build.extraction.statusNotAvailable");
  }

  return status === "recorded" ? t("build.extraction.statusRecorded") : t("build.extraction.statusNotStarted");
}

// Returns compact copy for build step status.
function stepStatusLabel(t: TFunction<"profile">, status: TimelineStepStatus): string {
  if (status === "not_available") {
    return t("build.timeline.statusNotAvailable");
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

const sectionToggleSx = {
  alignItems: "center",
  background: "transparent",
  border: 0,
  color: "text.secondary",
  cursor: "pointer",
  display: "inline-flex",
  p: 0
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
