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
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  SourceBindingSummary,
  TraceConsoleProfileBuildDomainProgress,
  TraceConsoleProfileBuildExplainabilityResponse,
  TraceConsoleProfileBuildStepView,
  WorkspaceRole
} from "@persona-memory/contracts";
import { AppShell } from "../shell/AppShell";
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
          runDetailState={runDetailState}
          state={viewState}
          workspaceId={workspaceId}
        />
      </Stack>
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
  workspaceId
}: ProfileBuildContentProps): ReactNode {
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
  workspaceId
}: {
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
          runDetailState={runDetailState}
          sources={state.sources}
          unavailableProcessedSourceCount={unavailableProcessedSources.length}
          roles={state.roles}
          workspaceId={workspaceId}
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
  runDetailState,
  onStartBuild,
  sources,
  roles,
  unavailableProcessedSourceCount,
  workspaceId
}: {
  canStart: boolean;
  isStarting: boolean;
  onStartBuild(): void;
  roles: WorkspaceRole[];
  runDetailState: ProfileBuildRunDetailState;
  sources: SourceBindingSummary[];
  unavailableProcessedSourceCount: number;
  workspaceId: string;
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
          {unavailableProcessedSourceCount === 0 ? null : (
            <Alert severity="info">
              {unavailableProcessedSourceCount} processed source
              {unavailableProcessedSourceCount === 1 ? " has" : "s have"} already been discarded after Profile Build retention.
              Open Profile Preview to inspect saved PersonaDocuments, or re-upload the source before starting another build.
            </Alert>
          )}
          {runDetailState.status === "idle" ? (
            <Alert severity="info">No profile build started in this browser session.</Alert>
          ) : null}
          {runDetailState.status === "loading" ? (
            <Alert severity="info">Loading persisted build run {runDetailState.profileBuildRunId}.</Alert>
          ) : null}
          {runDetailState.status === "error" ? (
            <Alert severity="error">
              <Typography component="p" sx={{ fontWeight: 800 }}>
                {runDetailState.errorCode}
              </Typography>
              <Typography component="p">{runDetailState.message}</Typography>
            </Alert>
          ) : null}
          {runDetailState.status === "ready" ? (
            <PersistedBuildRun
              detail={runDetailState.detail}
              roles={roles}
              sources={sources}
              workspaceId={workspaceId}
            />
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders persisted run detail from the Trace Console proxy.
function PersistedBuildRun({
  detail,
  sources,
  roles,
  workspaceId
}: {
  detail: TraceConsoleProfileBuildExplainabilityResponse;
  roles: WorkspaceRole[];
  sources: SourceBindingSummary[];
  workspaceId: string;
}): ReactNode {
  const sourceById = new Map(sources.map((source) => [source.sourceDocumentId, source]));
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const providerTraceSummary = summarizeProviderTraces(detail);
  const hasVerifiedCandidates = detail.domainProgress.some((domain) => domain.verifiedCount > 0);
  const traceDetailHref = `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(detail.run.id)}`;

  return (
    <Stack spacing={2}>
      <Alert severity="success">Build run loaded from persisted trace state.</Alert>
      <BuildRunField label="profileBuildRunId" value={detail.run.id} />
      <BuildRunField label="status" value={detail.run.status} />

      <BuildRunSummaryList
        emptyLabel="No source documents recorded for this run."
        ids={detail.run.sourceDocumentIds}
        renderItem={(sourceDocumentId) => {
          const source = sourceById.get(sourceDocumentId);

          return source === undefined
            ? sourceDocumentId
            : `${source.filename ?? source.sourceDocumentId} (${source.canonicalMessageCount} messages)`;
        }}
        title="Source documents"
      />

      <BuildRunSummaryList
        emptyLabel="No target roles recorded for this run."
        ids={detail.run.targetRoleIds}
        renderItem={(roleId) => {
          const role = roleById.get(roleId);

          return role === undefined ? roleId : `${role.displayName} (${role.profileClass})`;
        }}
        title="Target roles"
      />

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        <Chip label={`${providerTraceSummary.total} provider traces`} size="small" />
        <Chip label={`${providerTraceSummary.parsed} parsed`} size="small" />
        <Chip label={`${providerTraceSummary.rejected} rejected`} size="small" />
        <Chip label={`${providerTraceSummary.failed} failed`} size="small" />
      </Box>

      {detail.providerTraces.length === 0 ? <Alert severity="info">Extraction has not run yet.</Alert> : null}
      {hasVerifiedCandidates ? null : <Alert severity="info">No verified candidates have been recorded.</Alert>}
      {detail.versionCommits.length === 0 ? <Alert severity="info">No PersonaDocument version has been saved.</Alert> : null}

      <ProfileBuildSteps steps={detail.stepViews} />
      <ProfileBuildDomainProgressCards domainProgress={detail.domainProgress} />

      {detail.issues.length === 0 ? null : (
        <Alert severity="warning">
          <Typography component="p" sx={{ fontWeight: 800 }}>
            Issues
          </Typography>
          {detail.issues.map((issue) => (
            <Typography key={`${issue.issueCode}:${issue.createdAt}`} component="p">
              {issue.issueCode}: {issue.message}
            </Typography>
          ))}
        </Alert>
      )}

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { xs: "stretch", sm: "center" } }}>
        <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`} variant="outlined">
          Open Trace Console
        </Button>
        <Button LinkComponent={Link} href={traceDetailHref} variant="outlined">
          Open trace detail JSON
        </Button>
      </Stack>
    </Stack>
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
    <Stack spacing={0.75}>
      <Typography sx={{ fontWeight: 900 }}>{title}</Typography>
      {ids.length === 0 ? (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {emptyLabel}
        </Typography>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {ids.map((id) => (
            <Chip key={id} label={renderItem(id)} size="small" />
          ))}
        </Box>
      )}
    </Stack>
  );
}

// Renders the seven logical build steps with user-facing labels and explanations.
function ProfileBuildSteps({ steps }: { steps: TraceConsoleProfileBuildStepView[] }): ReactNode {
  return (
    <Stack spacing={1.25}>
      <Typography component="h4" variant="h3">
        Build steps
      </Typography>
      {steps.map((step) => (
        <Box key={step.stepName} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25 }}>
          <Stack spacing={0.8}>
            <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
              <Stack spacing={0.25} sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{step.label}</Typography>
                <Typography sx={{ color: "text.secondary", fontFamily: "monospace", overflowWrap: "anywhere" }} variant="body2">
                  {step.stepName}
                </Typography>
              </Stack>
              <StepStatusChip status={step.status} />
            </Box>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              {step.description}
            </Typography>
            {step.status === "not_started" || (step.status === "queued" && step.startedAt === undefined) ? (
              <Typography sx={{ color: "text.secondary" }} variant="body2">
                This step has not started yet.
              </Typography>
            ) : null}
            {step.startedAt === undefined ? null : <BuildRunField label="startedAt" value={step.startedAt} />}
            {step.finishedAt === undefined ? null : <BuildRunField label="finishedAt" value={step.finishedAt} />}
            {step.errorSummary === undefined ? null : <BuildRunField label="error" value={JSON.stringify(step.errorSummary)} />}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

// Renders five-domain progress without inventing extraction results.
function ProfileBuildDomainProgressCards({
  domainProgress
}: {
  domainProgress: TraceConsoleProfileBuildDomainProgress[];
}): ReactNode {
  return (
    <Stack spacing={1.25}>
      <Typography component="h4" variant="h3">
        Five-domain progress
      </Typography>
      <Grid container spacing={1}>
        {domainProgress.map((domain) => (
          <Grid key={domain.section} size={{ xs: 12, sm: 6 }}>
            <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25, height: "100%" }}>
              <Stack spacing={1}>
                <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
                  <Typography sx={{ fontWeight: 900 }}>{domain.label}</Typography>
                  <Chip label={domain.status} size="small" />
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  <Chip label={`${domain.candidateCount} candidates`} size="small" />
                  <Chip label={`${domain.verifiedCount} verified`} size="small" />
                  <Chip label={`${domain.rejectedCount} rejected`} size="small" />
                </Box>
                <Typography sx={{ color: "text.secondary" }} variant="body2">
                  No extraction results have been recorded for this run yet.
                </Typography>
              </Stack>
            </Box>
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}

// Renders one stable status chip for build steps.
function StepStatusChip({ status }: { status: TraceConsoleProfileBuildStepView["status"] }): ReactNode {
  const color =
    status === "succeeded"
      ? "success"
      : status === "failed" || status === "rejected"
        ? "error"
        : status === "running"
          ? "warning"
          : "default";

  return <Chip color={color} label={status} size="small" />;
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
// Renders one build response metadata field.
function BuildRunField({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "140px 1fr" } }}>
      <Typography sx={{ color: "text.secondary", fontWeight: 800 }}>{label}</Typography>
      <Typography sx={{ minWidth: 0, overflowWrap: "anywhere" }}>{value}</Typography>
    </Box>
  );
}
