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
    <Stack spacing={2}>
      <BuildReadinessCard
        contextRoleCount={contextRoles.length}
        processedSourceCount={processedSources.length}
        targetRoleCount={targetRoles.length}
        totalSourceCount={state.sources.length}
        unavailableProcessedSourceCount={unavailableProcessedSources.length}
      />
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
    </Stack>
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

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h3" variant="h3">
              Build readiness
            </Typography>
            <Chip color={bindingReady && targetReady ? "success" : "warning"} label={bindingReady && targetReady ? "ready" : "blocked"} size="small" />
          </Box>
          <Grid container spacing={1}>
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
          <Stack spacing={0.5}>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              Target owns PersonaDocument and Persona Agent.
            </Typography>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              Context can become RelationshipMemory counterpart.
            </Typography>
            <Typography sx={{ color: "text.secondary" }} variant="body2">
              Other / excluded speakers never enter Profile Build.
            </Typography>
          </Stack>
          {unavailableProcessedSourceCount === 0 ? null : (
            <Alert severity="info">
              {unavailableProcessedSourceCount} processed source
              {unavailableProcessedSourceCount === 1 ? " is" : "s are"} retained only as history after cleanup.
            </Alert>
          )}
        </Stack>
      </CardContent>
    </Card>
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
    <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, height: "100%", p: 1.25 }}>
      <Stack spacing={0.75}>
        <Typography sx={{ color: "text.secondary", fontWeight: 800 }} variant="body2">
          {label}
        </Typography>
        <Chip color={tone} label={value} size="small" sx={{ width: "fit-content" }} />
      </Stack>
    </Box>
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
            <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{source.filename ?? "Untitled source"}</Typography>
            <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
              Imported {source.createdAt}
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
            <Alert severity="info">Loading persisted build run.</Alert>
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
  const traceDetailHref = `/api/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(detail.run.id)}`;

  return (
    <Stack spacing={2}>
      <BuildRunOutcomeBanner detail={detail} />

      <Stack spacing={1}>
        <Typography component="h4" variant="h3">
          Run metadata
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`status: ${detail.run.status}`} size="small" />
          <Chip label={`policy: ${detail.run.policyVersion}`} size="small" />
          <Chip label={`prompt: ${detail.run.promptVersion}`} size="small" />
          <Chip label={`updated: ${detail.run.updatedAt}`} size="small" />
        </Box>
      </Stack>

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

      <BuildRunSummaryList
        emptyLabel="No target roles recorded for this run."
        ids={detail.run.targetRoleIds}
        renderItem={(roleId) => {
          const role = roleById.get(roleId);

          return role === undefined ? "Role recorded in trace detail" : `${role.displayName} (${role.profileClass})`;
        }}
        title="Target roles"
      />

      <ProviderTraceSummary providerTraceSummary={providerTraceSummary} />

      <ProfileBuildSteps steps={detail.stepViews} />
      <ProfileBuildDomainProgressCards domainProgress={detail.domainProgress} />
      <CandidateAndRejectionSummary detail={detail} roleById={roleById} />
      <MergeVersionRetentionSummary detail={detail} roleById={roleById} sourceById={sourceById} />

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

      {detail.run.warnings.length === 0 ? null : (
        <Alert severity="warning">
          <Typography component="p" sx={{ fontWeight: 800 }}>
            Redacted warnings
          </Typography>
          {detail.run.warnings.map((warning) => (
            <Typography key={warning} component="p">
              {warning}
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

// Renders user-facing status copy for the persisted build run status.
function BuildRunOutcomeBanner({ detail }: { detail: TraceConsoleProfileBuildExplainabilityResponse }): ReactNode {
  const copyByStatus: Record<TraceConsoleProfileBuildExplainabilityResponse["run"]["status"], { severity: "success" | "info" | "warning" | "error"; title: string; body: string }> = {
    queued: {
      severity: "info",
      title: "Build queued",
      body: "The workflow has been accepted and is waiting for worker execution."
    },
    running: {
      severity: "warning",
      title: "Build running",
      body: "The worker is updating persisted trace state as the build progresses."
    },
    completed: {
      severity: "success",
      title: "Build completed",
      body: "A PersonaDocument version was saved when the workflow produced accepted changes."
    },
    completed_no_delta: {
      severity: "info",
      title: "No profile delta",
      body: "No PersonaDocument version was saved for this run."
    },
    failed: {
      severity: "error",
      title: "Build failed",
      body: "The main page shows only redacted error and warning summaries. Open Trace for persisted details."
    },
    cancelled: {
      severity: "warning",
      title: "Build cancelled",
      body: "The workflow did not complete and no new PersonaDocument version should be assumed."
    }
  };
  const copy = copyByStatus[detail.run.status];

  return (
    <Alert severity={copy.severity}>
      <Typography component="p" sx={{ fontWeight: 800 }}>
        {copy.title}
      </Typography>
      <Typography component="p">{copy.body}</Typography>
    </Alert>
  );
}

// Renders redacted provider-trace counts without showing provider payloads.
function ProviderTraceSummary({
  providerTraceSummary
}: {
  providerTraceSummary: ReturnType<typeof summarizeProviderTraces>;
}): ReactNode {
  return (
    <Stack spacing={1}>
      <Typography component="h4" variant="h3">
        Redacted provider traces
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        <Chip label={`${providerTraceSummary.total} total`} size="small" />
        <Chip label={`${providerTraceSummary.parsed} parsed`} size="small" />
        <Chip label={`${providerTraceSummary.rejected} rejected`} size="small" />
        <Chip label={`${providerTraceSummary.failed} failed`} size="small" />
      </Box>
      {providerTraceSummary.total === 0 ? <Alert severity="info">Extraction has not run yet.</Alert> : null}
    </Stack>
  );
}

// Renders candidate and rejection count summaries from persisted verification rows.
function CandidateAndRejectionSummary({
  detail,
  roleById
}: {
  detail: TraceConsoleProfileBuildExplainabilityResponse;
  roleById: Map<string, WorkspaceRole>;
}): ReactNode {
  if (detail.candidateDetail.summaries.length === 0) {
    return <Alert severity="info">No verified candidates have been recorded.</Alert>;
  }

  return (
    <Stack spacing={1.25}>
      <Typography component="h4" variant="h3">
        Candidate and rejection summary
      </Typography>
      {detail.candidateDetail.summaries.map((summary) => {
        const roleName = summary.targetRoleId === undefined ? "Unassigned target" : roleById.get(summary.targetRoleId)?.displayName ?? "Target recorded in trace detail";

        return (
          <Box key={`${summary.targetRoleId ?? "unassigned"}:${summary.section}`} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25 }}>
            <Stack spacing={1}>
              <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
                <Stack spacing={0.25}>
                  <Typography sx={{ fontWeight: 900 }}>{profileDomainProductName(summary.section)}</Typography>
                  <Typography sx={{ color: "text.secondary" }} variant="body2">
                    {roleName}
                  </Typography>
                </Stack>
                <Chip label={profileDomainDisplayLabel(summary.section)} size="small" />
              </Box>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Chip label={`${summary.totalCount} candidates`} size="small" />
                <Chip color="success" label={`${summary.acceptedCount} accepted`} size="small" />
                <Chip color={summary.rejectedCount > 0 ? "warning" : "default"} label={`${summary.rejectedCount} rejected`} size="small" />
              </Box>
              {summary.rejectionReasons.length === 0 ? null : (
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  {summary.rejectionReasons.map((reason) => (
                    <Chip key={reason.reason} label={`${reason.reason}: ${reason.count}`} size="small" />
                  ))}
                </Box>
              )}
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}

// Renders persisted merge, version-save, head movement, and retention outcomes.
function MergeVersionRetentionSummary({
  detail,
  roleById,
  sourceById
}: {
  detail: TraceConsoleProfileBuildExplainabilityResponse;
  roleById: Map<string, WorkspaceRole>;
  sourceById: Map<string, SourceBindingSummary>;
}): ReactNode {
  const hasMergeSummary = Object.keys(detail.mergeSummary).length > 0;
  const savedVersions = detail.versionCommits;
  const retentionResult = detail.retentionResult;

  return (
    <Stack spacing={1.25}>
      <Typography component="h4" variant="h3">
        Merge, version, and retention summary
      </Typography>
      {hasMergeSummary ? (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {Object.entries(detail.mergeSummary).map(([key, value]) => (
            <Chip key={key} label={`${key}: ${formatSummaryValue(value)}`} size="small" />
          ))}
        </Box>
      ) : (
        <Alert severity="info">No merge summary has been recorded.</Alert>
      )}

      {savedVersions.length === 0 ? (
        <Alert severity="info">No PersonaDocument version was saved for this run.</Alert>
      ) : (
        <Stack spacing={1}>
          {savedVersions.map((commit) => {
            const roleName = roleById.get(commit.targetRoleId)?.displayName ?? "Target recorded in trace detail";

            return (
              <Box key={commit.id} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.25 }}>
                <Stack spacing={0.75}>
                  <Typography sx={{ fontWeight: 900 }}>version #{commit.commitNumber}</Typography>
                  <Typography sx={{ color: "text.secondary" }} variant="body2">
                    {roleName} saved from {commit.trigger} at {commit.createdAt}
                  </Typography>
                </Stack>
              </Box>
            );
          })}
        </Stack>
      )}

      {detail.headMovements.length === 0 ? null : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${detail.headMovements.length} head movement${detail.headMovements.length === 1 ? "" : "s"}`} size="small" />
          {detail.headMovements.map((movement) => (
            <Chip key={movement.id} label={`${movement.reason} by ${movement.requestedBy}`} size="small" />
          ))}
        </Box>
      )}

      {retentionResult === undefined ? (
        <Alert severity="info">No retention cleanup result has been recorded.</Alert>
      ) : (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip
            label={`${retentionResult.discardedSourceDocumentIds.length} source${retentionResult.discardedSourceDocumentIds.length === 1 ? "" : "s"} discarded`}
            size="small"
          />
          <Chip label={`${retentionResult.redactedCanonicalMessageCount} canonical messages redacted`} size="small" />
          {retentionResult.discardedSourceDocumentIds.map((sourceDocumentId) => {
            const source = sourceById.get(sourceDocumentId);

            return <Chip key={sourceDocumentId} label={source?.filename ?? "Source recorded in trace detail"} size="small" />;
          })}
        </Box>
      )}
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
            {step.errorSummary === undefined ? null : <BuildRunField label="Redacted error" value={JSON.stringify(step.errorSummary)} />}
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
                  <Stack spacing={0.25}>
                    <Typography sx={{ fontWeight: 900 }}>{domain.label}</Typography>
                    <Typography sx={{ color: "text.secondary" }} variant="body2">
                      {profileDomainProductName(domain.section)}
                    </Typography>
                  </Stack>
                  <Chip label={domain.status} size="small" />
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  <Chip label={`${domain.candidateCount} candidates`} size="small" />
                  <Chip label={`${domain.verifiedCount} verified`} size="small" />
                  <Chip label={`${domain.rejectedCount} rejected`} size="small" />
                </Box>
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
