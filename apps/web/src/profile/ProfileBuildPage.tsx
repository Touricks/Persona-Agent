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
import type { TFunction } from "i18next";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  profileBuildDomainMetadataMap,
  profileBuildExplainabilityStepNames,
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
import { AppShell } from "../shell/AppShell";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
import { getTraceConsoleOverview } from "../trace/trace-console-client";
import {
  isProfileBuildRunQueuedOverdue,
  selectAgentRunSummary,
  selectResumableProfileBuildRunId,
  selectRunFailureCode,
  selectSectionStatus,
  shouldPollProfileBuildRun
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

// Returns whether the persisted run detail proves an in-flight (queued/running) build. The loading
// intermediate state deliberately does not count toward this: it is a millisecond-scale window, and
// the backend 409 conflict plus the automatic run takeover cover any duplicate trigger during it.
export function hasInFlightProfileBuildRun(runDetailState: ProfileBuildRunDetailState): boolean {
  return runDetailState.status === "ready" && shouldPollProfileBuildRun(runDetailState.detail.run.status);
}

// Renders the stateful Profile Build page inside the workspace shell.
export function ProfileBuildPage({ workspaceId }: ProfileBuildPageProps): ReactNode {
  const { t } = useTranslation("profile");
  const [viewState, setViewState] = useState<ProfileBuildViewState>({ status: "loading" });
  const [mutationKind, setMutationKind] = useState<ProfileBuildMutationKind>("idle");
  const [actionError, setActionError] = useState<ProfileBuildApiErrorState>();
  const [activeRunId, setActiveRunId] = useState<string>();
  const [runDetailState, setRunDetailState] = useState<ProfileBuildRunDetailState>({ status: "idle" });
  const [startConflictRunId, setStartConflictRunId] = useState<string>();
  // Synchronous single-flight latch: two clicks fired in the same frame both read the stale
  // mutationKind/runDetailState from their closures, but the ref flips before the second one runs.
  const startInFlightRef = useRef(false);

  // Resolves the run already queued/running for this workspace (newest-first), or undefined. Shared by
  // the mount resume path and the 409 conflict path so both trust the same server-owned run truth.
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

  // Resumes polling for a run already queued/running for this workspace, without clobbering a run
  // this browser session just started via handleStartBuild.
  useEffect(() => {
    let cancelled = false;
    void resolveInFlightRunId().then((resumableRunId) => {
      if (cancelled || resumableRunId === undefined) {
        return;
      }
      setActiveRunId((current) => current ?? resumableRunId);
    });

    return () => {
      cancelled = true;
    };
  }, [resolveInFlightRunId]);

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
            setActiveRunId(runId);
            setRunDetailState({ status: "loading", profileBuildRunId: runId });
            setStartConflictRunId(runId);
            return;
          }
        }

        setActionError(result);
        return;
      }

      setActiveRunId(result.run.id);
      setRunDetailState({ status: "loading", profileBuildRunId: result.run.id });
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
  workspaceId,
  expandListsForServerRender = false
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
      <Stack direction={{ xs: "column", lg: "row" }} spacing={2.25} sx={{ flexShrink: 0 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <BuildReadinessCard
            contextRoleCount={contextRoles.length}
            processedSourceCount={processedSources.length}
            targetRoleCount={targetRoles.length}
            totalSourceCount={state.sources.length}
          />
        </Box>
        <Box sx={{ flexShrink: 0, width: { xs: "auto", lg: 320 } }}>
          <TargetScopeStrip contextRoles={contextRoles} targetRoles={targetRoles} />
        </Box>
      </Stack>

      <Grid container spacing={2.25} sx={{ flex: { lg: 1 }, minHeight: 0 }}>
        <Grid size={{ xs: 12, lg: 8 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <ScrollFillPane as="stack" dataTestId="profile-build-primary-column" spacing={2.25}>
            <ProfileBuildDomainProgressCards domainProgress={runDetail?.domainProgress} />
            <ProfileBuildSteps expandListsForServerRender={expandListsForServerRender} steps={runDetail?.stepViews} />
            {runDetail === undefined ? null : (
              <PersistedBuildRun
                detail={runDetail}
                expandListsForServerRender={expandListsForServerRender}
                roles={state.roles}
                sources={state.sources}
                workspaceId={workspaceId}
              />
            )}
          </ScrollFillPane>
        </Grid>
        <Grid size={{ xs: 12, lg: 4 }} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <ScrollFillPane as="stack" dataTestId="profile-build-side-column" spacing={2.25}>
            <ProfileBuildActionCard
              canStart={canStart}
              isStarting={isStarting}
              onStartBuild={onStartBuild}
              runDetailState={runDetailState}
              unavailableProcessedSourceCount={unavailableProcessedSources.length}
            />
            <ProfileBuildScopeCard
              contextRoles={contextRoles}
              expandListsForServerRender={expandListsForServerRender}
              processedSources={processedSources}
              targetRoles={targetRoles}
            />
            <ProfileBuildTraceLink runDetailState={runDetailState} workspaceId={workspaceId} />
          </ScrollFillPane>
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
  const { t } = useTranslation("profile");
  return (
    <Box
      data-testid="target-scope-card"
      sx={{
        ...glassPanelSx,
        borderColor: "rgba(168, 85, 247, 0.28)",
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
  contextRoleCount
}: {
  contextRoleCount: number;
  processedSourceCount: number;
  targetRoleCount: number;
  totalSourceCount: number;
}): ReactNode {
  const { t } = useTranslation("profile");
  const bindingReady = processedSourceCount > 0;
  const targetReady = targetRoleCount > 0;
  const readyToQueue = bindingReady && targetReady;

  return (
    <Box
      data-testid="build-readiness-card"
      sx={{
        ...glassPanelSx,
        borderColor: readyToQueue ? "rgba(34, 211, 238, 0.34)" : "rgba(245, 158, 11, 0.30)",
        height: "100%",
        p: { xs: 1.6, md: 1.8 }
      }}
    >
      <Stack spacing={1.2}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography component="h2" data-testid="build-readiness-title" sx={panelEyebrowSx}>
            {t("build.readiness.title")}
          </Typography>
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
              tone={bindingReady ? "success" : "warning"}
              value={bindingReady ? t("build.readiness.bindingReady") : t("build.readiness.bindingBlocked")}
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
  expandListsForServerRender = false
}: {
  contextRoles: WorkspaceRole[];
  expandListsForServerRender?: boolean;
  processedSources: SourceBindingSummary[];
  targetRoles: WorkspaceRole[];
}): ReactNode {
  const { t } = useTranslation("profile");
  const newestProcessedSource = selectNewestProcessedSource(processedSources);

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
              {t("build.scope.processedSourcesEmpty")}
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
              {t("build.scope.sourceImported", { date: source.createdAt })}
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
function ProfileBuildActionCard({
  canStart,
  isStarting,
  runDetailState,
  onStartBuild,
  unavailableProcessedSourceCount
}: {
  canStart: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  runDetailState: ProfileBuildRunDetailState;
  unavailableProcessedSourceCount: number;
}): ReactNode {
  const { t } = useTranslation("profile");
  const inFlight = hasInFlightProfileBuildRun(runDetailState);
  return (
    <Box sx={{ ...glassPanelSx, p: { xs: 2, md: 2.25 } }}>
      <Stack spacing={1.75}>
        <Typography component="h2" data-testid="build-run-title" sx={panelEyebrowSx}>
          {t("build.run.title")}
        </Typography>
        <Button
          disabled={!canStart || isStarting || inFlight}
          endIcon={<ArrowForwardIcon />}
          fullWidth
          onClick={onStartBuild}
          variant="contained"
        >
          {isStarting ? t("build.run.starting") : t("build.run.start")}
        </Button>
        {canStart ? null : <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)" }}>{t("build.run.startBlocked")}</Box>}
        {inFlight ? <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)" }}>{t("build.run.inFlightBlocked")}</Box> : null}
        {unavailableProcessedSourceCount === 0 ? null : (
          <Box sx={noticePanelSx}>{t("build.run.discardedNotice", { count: unavailableProcessedSourceCount })}</Box>
        )}
        {renderRunDetailState(t, runDetailState)}
      </Stack>
    </Box>
  );
}

// Renders the read-only trace console link for the latest run state.
function ProfileBuildTraceLink({
  runDetailState,
  workspaceId
}: {
  runDetailState: ProfileBuildRunDetailState;
  workspaceId: string;
}): ReactNode {
  const { t } = useTranslation("profile");
  const traceHref =
    runDetailState.status === "ready"
      ? `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(runDetailState.detail.run.id)}`
      : `/workspaces/${encodeURIComponent(workspaceId)}/trace`;

  return (
    <Button LinkComponent={Link} fullWidth href={traceHref} sx={{ justifyContent: "space-between" }} variant="outlined">
      {runDetailState.status === "ready" ? t("build.run.openBuildTrace") : t("build.run.openTraceConsole")}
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
  const { t } = useTranslation("profile");
  const sourceById = new Map(sources.map((source) => [source.sourceDocumentId, source]));
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const traceDetailHref = `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(detail.run.id)}`;

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.24)" }}>
      <Stack spacing={1}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("build.run.metadataTitle")}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("build.run.metaStatus", { value: detail.run.status })} size="small" sx={runStatusChipSx(detail.run.status)} />
          <Chip label={t("build.run.metaPolicy", { value: detail.run.policyVersion })} size="small" sx={neutralChipSx} />
          <Chip label={t("build.run.metaPrompt", { value: detail.run.promptVersion })} size="small" sx={neutralChipSx} />
          <Chip label={t("build.run.metaUpdated", { value: detail.run.updatedAt })} size="small" sx={neutralChipSx} />
        </Box>
      </Stack>

      <Grid container spacing={2} sx={{ mt: 2 }}>
        <Grid size={{ xs: 12, md: 6 }}>
          <BuildRunSummaryList
            emptyLabel={t("build.run.sourceDocumentsEmpty")}
            ids={detail.run.sourceDocumentIds}
            renderItem={(sourceDocumentId) => {
              const source = sourceById.get(sourceDocumentId);

              return source === undefined
                ? t("build.run.sourceRecorded")
                : t("build.run.sourceLine", { filename: source.filename ?? t("build.scope.sourceUntitled"), count: source.canonicalMessageCount });
            }}
            title={t("build.run.sourceDocumentsTitle")}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <BuildRunSummaryList
            emptyLabel={t("build.run.targetRolesEmpty")}
            ids={detail.run.targetRoleIds}
            renderItem={(roleId) => {
              const role = roleById.get(roleId);

              return role === undefined
                ? t("build.run.roleRecorded")
                : t("build.run.roleLine", { name: role.displayName, profileClass: role.profileClass });
            }}
            title={t("build.run.targetRolesTitle")}
          />
        </Grid>
      </Grid>

      <Grid container spacing={2} sx={{ mt: 2 }}>
        <Grid size={{ xs: 12, lg: 4 }}>
          <ProviderTraceSummary disablePortalForServerRender={expandListsForServerRender} providerTraces={detail.providerTraces} />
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
            {t("build.run.issuesTitle")}
          </Typography>
          <ExpandableListSection
            count={detail.issues.length}
            dialogTitle={t("build.run.issuesDialogTitle")}
            disablePortalForServerRender={expandListsForServerRender}
            initialExpanded={expandListsForServerRender}
            latest={renderBuildIssue(t, detail.issues[detail.issues.length - 1])}
          >
            <Stack spacing={0.75}>{detail.issues.map((issue) => renderBuildIssue(t, issue))}</Stack>
          </ExpandableListSection>
        </Box>
      )}

      {detail.run.warnings.length === 0 ? null : (
        <Box sx={{ ...noticePanelSx, borderColor: "rgba(245, 158, 11, 0.28)", mt: 2 }}>
          <Typography component="p" sx={{ fontWeight: 900 }}>
            {t("build.run.warningsTitle")}
          </Typography>
          <ExpandableListSection
            count={detail.run.warnings.length}
            dialogTitle={t("build.run.warningsDialogTitle")}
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
          {t("build.run.openTraceConsole")}
        </Button>
        <Button LinkComponent={Link} href={traceDetailHref} variant="outlined">
          {t("build.run.openBuildTrace")}
        </Button>
      </Stack>
    </Box>
  );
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

// Renders one redacted Profile Build issue row for collapsed and expanded views.
function renderBuildIssue(t: TFunction<"profile">, issue: TraceConsoleProfileBuildExplainabilityResponse["issues"][number] | undefined): ReactNode {
  if (issue === undefined) {
    return null;
  }

  return (
    <Typography key={`${issue.issueCode}:${issue.createdAt}`} component="p">
      {t("build.run.issueLine", { code: issue.issueCode, message: issue.message })}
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

// Renders redacted provider-trace counts and a per-trace list including rejection reasons.
function ProviderTraceSummary({
  disablePortalForServerRender = false,
  providerTraces
}: {
  disablePortalForServerRender?: boolean;
  providerTraces: TraceConsoleProfileBuildExplainabilityResponse["providerTraces"];
}): ReactNode {
  const { t } = useTranslation("profile");
  const providerTraceSummary = summarizeProviderTraces(providerTraces);

  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={1}>
        <Typography component="h3" sx={panelEyebrowSx}>
          {t("build.run.providerTracesTitle")}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("build.run.providerTotal", { count: providerTraceSummary.total })} size="small" sx={neutralChipSx} />
          <Chip label={t("build.run.providerParsed", { count: providerTraceSummary.parsed })} size="small" sx={successChipSx} />
          <Chip label={t("build.run.providerRejected", { count: providerTraceSummary.rejected })} size="small" sx={warningChipSx} />
          <Chip
            label={t("build.run.providerFailed", { count: providerTraceSummary.failed })}
            size="small"
            sx={providerTraceSummary.failed > 0 ? errorChipSx : neutralChipSx}
          />
        </Box>
        {providerTraces.length === 0 ? (
          <Box sx={noticePanelSx}>{t("build.run.extractionNotRun")}</Box>
        ) : (
          <ExpandableListSection
            count={providerTraces.length}
            dialogTitle={t("build.run.providerTracesTitle")}
            disablePortalForServerRender={disablePortalForServerRender}
            initialExpanded={disablePortalForServerRender}
            latest={renderProviderTraceRow(providerTraces[providerTraces.length - 1])}
          >
            <Stack spacing={1}>{providerTraces.map((trace) => renderProviderTraceRow(trace))}</Stack>
          </ExpandableListSection>
        )}
      </Stack>
    </Box>
  );
}

// Renders one provider trace row, surfacing the redacted rejection reason when not parsed.
function renderProviderTraceRow(
  trace: TraceConsoleProfileBuildExplainabilityResponse["providerTraces"][number] | undefined
): ReactNode {
  if (trace === undefined) {
    return null;
  }

  return (
    <Box key={trace.id} sx={nestedPanelSx}>
      <Stack spacing={0.5}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{trace.providerSurfaceId}</Typography>
          <Chip
            label={trace.parseStatus}
            size="small"
            sx={trace.parseStatus === "parsed" ? successChipSx : trace.parseStatus === "rejected" ? warningChipSx : errorChipSx}
          />
        </Box>
        {trace.parseStatus === "parsed" || trace.rejectionReason === undefined ? null : (
          <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
            {trace.rejectionReason}
          </Typography>
        )}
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
  const { t } = useTranslation("profile");
  const summaries = detail.candidateDetail.summaries;
  if (summaries.length === 0) {
    return <Box sx={{ ...subtlePanelSx, height: "100%" }}>{t("build.run.candidateSummaryEmpty")}</Box>;
  }
  const latestSummary = summaries[summaries.length - 1];

  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={1.25}>
        <Typography component="h3" sx={panelEyebrowSx}>
          {t("build.run.candidateSummaryTitle")}
        </Typography>
        <ExpandableListSection
          count={summaries.length}
          dialogTitle={t("build.run.candidateSummaryTitle")}
          disablePortalForServerRender={disablePortalForServerRender}
          initialExpanded={disablePortalForServerRender}
          latest={renderCandidateSummaryCard(t, latestSummary, roleById)}
        >
          <Stack spacing={1}>{summaries.map((summary) => renderCandidateSummaryCard(t, summary, roleById))}</Stack>
        </ExpandableListSection>
      </Stack>
    </Box>
  );
}

// Renders one persisted candidate summary card for collapsed and expanded views.
function renderCandidateSummaryCard(
  t: TFunction<"profile">,
  summary: TraceConsoleProfileBuildExplainabilityResponse["candidateDetail"]["summaries"][number] | undefined,
  roleById: Map<string, WorkspaceRole>
): ReactNode {
  if (summary === undefined) {
    return null;
  }

  const roleName =
    summary.targetRoleId === undefined
      ? t("build.run.candidateUnassigned")
      : roleById.get(summary.targetRoleId)?.displayName ?? t("build.run.candidateTargetRecorded");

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
          <Chip label={profileDomainDisplayLabel(t, summary.section)} size="small" sx={infoChipSx} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("build.run.candidateCandidates", { count: summary.totalCount })} size="small" sx={neutralChipSx} />
          <Chip label={t("build.run.candidateAccepted", { count: summary.acceptedCount })} size="small" sx={successChipSx} />
          <Chip
            label={t("build.run.candidateRejected", { count: summary.rejectedCount })}
            size="small"
            sx={summary.rejectedCount > 0 ? warningChipSx : neutralChipSx}
          />
        </Box>
        {summary.rejectionReasons.length === 0 ? null : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {summary.rejectionReasons.map((reason) => (
              <Chip key={reason.reason} label={t("build.run.candidateReason", { reason: reason.reason, count: reason.count })} size="small" sx={warningChipSx} />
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
  const { t } = useTranslation("profile");
  const hasMergeSummary = Object.keys(detail.mergeSummary).length > 0;
  const savedVersions = detail.versionCommits;
  const retentionResult = detail.retentionResult;

  return (
    <Box sx={{ ...subtlePanelSx, height: "100%" }}>
      <Stack spacing={1.25}>
        <Typography component="h3" sx={panelEyebrowSx}>
          {t("build.run.mergeSummaryTitle")}
        </Typography>
      {hasMergeSummary ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {Object.entries(detail.mergeSummary).map(([key, value]) => (
            <Chip key={key} label={t("build.run.mergeChip", { key, value: formatSummaryValue(value) })} size="small" sx={neutralChipSx} />
          ))}
        </Box>
      ) : (
        <Box sx={noticePanelSx}>{t("build.run.mergeEmpty")}</Box>
      )}

      {savedVersions.length === 0 ? (
        <Box sx={noticePanelSx}>{t("build.run.versionEmpty")}</Box>
      ) : (
        <ExpandableListSection
          count={savedVersions.length}
          dialogTitle={t("build.run.savedVersionsDialogTitle")}
          disablePortalForServerRender={disablePortalForServerRender}
          initialExpanded={disablePortalForServerRender}
          latest={renderSavedVersionCard(t, savedVersions[savedVersions.length - 1], roleById)}
        >
          <Stack spacing={1}>{savedVersions.map((commit) => renderSavedVersionCard(t, commit, roleById))}</Stack>
        </ExpandableListSection>
      )}

      {detail.headMovements.length === 0 ? null : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("build.run.headMovements", { count: detail.headMovements.length })} size="small" sx={successChipSx} />
          {detail.headMovements.map((movement) => (
            <Chip
              key={movement.id}
              label={t("build.run.headMovementItem", { reason: movement.reason, requestedBy: movement.requestedBy })}
              size="small"
              sx={neutralChipSx}
            />
          ))}
        </Box>
      )}

      {retentionResult === undefined ? (
        <Box sx={noticePanelSx}>{t("build.run.retentionEmpty")}</Box>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip
            label={t("build.run.sourcesDiscarded", { count: retentionResult.discardedSourceDocumentIds.length })}
            size="small"
            sx={warningChipSx}
          />
          <Chip label={t("build.run.messagesRedacted", { count: retentionResult.redactedCanonicalMessageCount })} size="small" sx={neutralChipSx} />
          {retentionResult.discardedSourceDocumentIds.map((sourceDocumentId) => {
            const source = sourceById.get(sourceDocumentId);

            return <Chip key={sourceDocumentId} label={source?.filename ?? t("build.run.retentionSourceRecorded")} size="small" sx={neutralChipSx} />;
          })}
        </Box>
      )}
      </Stack>
    </Box>
  );
}

// Renders one saved Persona version card without exposing raw commit identifiers.
function renderSavedVersionCard(
  t: TFunction<"profile">,
  commit: TraceConsoleProfileBuildExplainabilityResponse["versionCommits"][number] | undefined,
  roleById: Map<string, WorkspaceRole>
): ReactNode {
  if (commit === undefined) {
    return null;
  }

  const roleName = roleById.get(commit.targetRoleId)?.displayName ?? t("build.run.candidateTargetRecorded");

  return (
    <Box key={commit.id} sx={nestedPanelSx}>
      <Stack spacing={0.75}>
        <Typography sx={{ fontWeight: 900 }}>{t("build.run.savedVersionNumber", { number: commit.commitNumber })}</Typography>
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {t("build.run.savedVersionMeta", { role: roleName, trigger: commit.trigger, date: commit.createdAt })}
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
  const currentStep = selectCurrentStepRow(rows);

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 211, 238, 0.30)" }}>
      <Stack spacing={1.6}>
        <Typography component="h2" data-testid="build-timeline-title" sx={panelEyebrowSx}>
          {t("build.timeline.title")}
        </Typography>
        <ExpandableListSection
          count={rows.length}
          dialogTitle={t("build.timeline.title")}
          disablePortalForServerRender={expandListsForServerRender}
          expandLabel={t("build.timeline.expandAll")}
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
  const { t } = useTranslation("profile");
  const stepSlug = profileBuildStepSlug[step.stepName];
  const stepLabel = stepSlug ? t(`common:buildStep.${stepSlug}.label`) : step.label;
  const stepDescription = stepSlug ? t(`common:buildStep.${stepSlug}.description`) : step.description;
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
          <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{stepLabel}</Typography>
          <StepStatusChip status={step.status} />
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
        {step.startedAt === undefined ? null : <BuildRunField label={t("build.run.fieldStartedAt")} value={step.startedAt} />}
        {step.status === "running" && step.startedAt !== undefined ? <RunningStepElapsed startedAt={step.startedAt} /> : null}
        {step.finishedAt === undefined ? null : <BuildRunField label={t("build.run.fieldFinishedAt")} value={step.finishedAt} />}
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

// Summarizes provider trace parse statuses without treating traces as profile truth.
function summarizeProviderTraces(providerTraces: TraceConsoleProfileBuildExplainabilityResponse["providerTraces"]): {
  failed: number;
  parsed: number;
  rejected: number;
  total: number;
} {
  return {
    total: providerTraces.length,
    parsed: providerTraces.filter((trace) => trace.parseStatus === "parsed").length,
    rejected: providerTraces.filter((trace) => trace.parseStatus === "rejected").length,
    failed: providerTraces.filter((trace) => trace.parseStatus === "failed").length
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
  if (status === "cancelled" || status === "completed_no_delta" || status === "completed_partial") {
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
