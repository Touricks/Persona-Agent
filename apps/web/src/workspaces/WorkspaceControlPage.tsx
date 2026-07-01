// Client-rendered workspace detail shell with workspace-scoped module links.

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
  Divider,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { WorkspaceHomeActivity, WorkspaceHomeModule, WorkspaceHomeNextAction } from "@persona-memory/contracts";

import { AppShell } from "../shell/AppShell";
import { getWorkspaceShellReadModel } from "../shell/read-model";
import { loadWorkspaceHomeSummary, type WorkspaceHomeState } from "./workspace-client";

interface WorkspaceControlPageProps {
  initialState?: WorkspaceHomeState;
  workspaceId: string;
}

// Renders the workspace detail route after loading the workspace by route param.
export function WorkspaceControlPage({ initialState, workspaceId }: WorkspaceControlPageProps): ReactNode {
  const [workspaceState, setWorkspaceState] = useState<WorkspaceHomeState>(initialState ?? { status: "loading" });
  const workspaceDisplayName = workspaceState.status === "ready" ? workspaceState.summary.workspace.displayName : undefined;
  const moduleStates = workspaceState.status === "ready" ? workspaceState.summary.modules : undefined;
  const readModel = getWorkspaceShellReadModel({
    ...(moduleStates === undefined ? {} : { moduleStates }),
    workspaceId,
    ...(workspaceDisplayName === undefined ? {} : { workspaceDisplayName })
  });

  useEffect(() => {
    if (initialState !== undefined) {
      return;
    }

    let isActive = true;

    // Loads the route-param workspace from the Product API.
    async function loadWorkspaceState(): Promise<void> {
      const nextState = await loadWorkspaceHomeSummary(workspaceId);
      if (isActive) {
        setWorkspaceState(nextState);
      }
    }

    void loadWorkspaceState();

    return () => {
      isActive = false;
    };
  }, [initialState, workspaceId]);

  return (
    <AppShell
      activeRoute="workspace"
      {...(moduleStates === undefined ? {} : { moduleStates })}
      workspaceId={workspaceId}
      {...(workspaceDisplayName === undefined ? {} : { workspaceDisplayName })}
    >
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Workspace Home
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Durable workspace state enters through source import, role binding, profile versioning, Persona Chat, and trace read models.
          </Typography>
        </Stack>

        {renderWorkspaceState(workspaceState, workspaceId, readModel.routes)}
      </Stack>
    </AppShell>
  );
}

// Renders loading, not-found, error, and workspace metadata states.
function renderWorkspaceState(
  workspaceState: WorkspaceHomeState,
  workspaceId: string,
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"]
): ReactNode {
  if (workspaceState.status === "loading") {
    return (
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1.2} sx={{ alignItems: "center" }}>
            <CircularProgress size={20} />
            <Typography>Loading workspace {workspaceId}</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (workspaceState.status === "not-found") {
    return (
      <Alert severity="warning">
        <Stack spacing={1}>
          <Typography sx={{ fontWeight: 800 }}>Workspace not found</Typography>
          <Typography>{workspaceState.message}</Typography>
          <Button LinkComponent={Link} href="/" sx={{ alignSelf: "flex-start" }} variant="outlined">
            Back to Workbench
          </Button>
        </Stack>
      </Alert>
    );
  }

  if (workspaceState.status === "error") {
    return (
      <Alert severity="error">
        <Stack spacing={0.5}>
          <Typography sx={{ fontWeight: 800 }}>{workspaceState.errorCode}</Typography>
          <Typography>{workspaceState.message}</Typography>
          {workspaceState.statusCode === undefined ? null : <Typography>Status {workspaceState.statusCode}</Typography>}
        </Stack>
      </Alert>
    );
  }

  return (
    <WorkspaceHomeReadyState state={workspaceState} routes={routes} />
  );
}

interface WorkspaceHomeReadyStateProps {
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"];
  state: Extract<WorkspaceHomeState, { status: "ready" }>;
}

// Renders the API-backed Workspace Home dashboard state.
function WorkspaceHomeReadyState({ routes, state }: WorkspaceHomeReadyStateProps): ReactNode {
  const moduleByKey = new Map(state.summary.modules.map((moduleState) => [moduleState.key, moduleState]));
  const action = state.summary.nextActions[0];

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
          p: { xs: 2, md: 3 },
          bgcolor: "rgba(92, 140, 255, 0.08)"
        }}
      >
        <Stack direction={{ xs: "column", lg: "row" }} spacing={2} sx={{ alignItems: { lg: "center" }, justifyContent: "space-between" }}>
          <Stack spacing={1}>
            <Typography component="h3" variant="h2">
              {state.summary.workspace.displayName}
            </Typography>
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 0.8 }}>
              <Chip label={`Created ${state.summary.workspace.createdAt}`} size="small" variant="outlined" />
              <Chip label={`Updated ${state.summary.workspace.updatedAt}`} size="small" variant="outlined" />
              <Chip label={`Last activity ${state.summary.workspace.lastActivityAt}`} size="small" variant="outlined" />
            </Box>
          </Stack>
          {action === undefined ? null : <NextActionCallout action={action} routes={routes} />}
        </Stack>
      </Box>

      <Grid container spacing={2}>
        {state.summary.modules.map((moduleState) => {
          const route = routes.find((item) => item.key === moduleState.key);
          if (route === undefined) {
            return null;
          }

          return (
            <Grid key={moduleState.key} size={{ xs: 12, sm: 6, lg: 4 }}>
              <WorkspaceHomeModuleCard moduleState={moduleState} route={route} />
            </Grid>
          );
        })}
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 5 }}>
          <WorkspaceHomeCountsPanel modules={state.summary.modules} />
        </Grid>
        <Grid size={{ xs: 12, lg: 7 }}>
          <WorkspaceHomeActivityPanel activity={state.summary.activity} moduleByKey={moduleByKey} />
        </Grid>
      </Grid>
    </Stack>
  );
}

interface NextActionCalloutProps {
  action: WorkspaceHomeNextAction;
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"];
}

// Renders the Product API-selected next action.
function NextActionCallout({ action, routes }: NextActionCalloutProps): ReactNode {
  const route = routes.find((item) => item.key === action.key);

  return (
    <Box sx={{ maxWidth: 420 }}>
      <Stack spacing={1.2}>
        <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", fontWeight: 800, textTransform: "uppercase" }}>
          Next action
        </Typography>
        <Typography component="p" variant="h3">
          {action.label}
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>{action.reason}</Typography>
        {route === undefined ? null : (
          <Button LinkComponent={Link} endIcon={<ArrowForwardIcon />} href={route.href} sx={{ alignSelf: "flex-start" }} variant="contained">
            Open {route.label}
          </Button>
        )}
      </Stack>
    </Box>
  );
}

interface WorkspaceHomeModuleCardProps {
  moduleState: WorkspaceHomeModule;
  route: ReturnType<typeof getWorkspaceShellReadModel>["routes"][number];
}

// Renders one module card with API-owned status and counts.
function WorkspaceHomeModuleCard({ moduleState, route }: WorkspaceHomeModuleCardProps): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.4} sx={{ height: "100%" }}>
          <Box sx={{ alignItems: "flex-start", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
            <Box>
              <Typography component="h3" variant="h3">
                {route.label}
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>{route.description}</Typography>
            </Box>
            <Chip label={moduleState.status} size="small" />
          </Box>
          <Divider />
          <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: "1fr 1fr" }}>
            <MetricValue label="Records" value={String(moduleState.primaryCount)} />
            <MetricValue label="Attention" value={String(moduleState.attentionCount)} />
          </Box>
          {moduleState.updatedAt === undefined ? (
            <Typography sx={{ color: "text.secondary", fontSize: "0.84rem" }}>No persisted activity yet</Typography>
          ) : (
            <Typography sx={{ color: "text.secondary", fontSize: "0.84rem" }}>Updated {moduleState.updatedAt}</Typography>
          )}
          <Button
            LinkComponent={Link}
            data-testid={`workspace-module-${route.key}`}
            endIcon={<ArrowForwardIcon />}
            href={route.href}
            sx={{ alignSelf: "flex-start", mt: "auto" }}
            variant="outlined"
          >
            Open
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface WorkspaceHomeCountsPanelProps {
  modules: readonly WorkspaceHomeModule[];
}

// Renders compact module totals without recomputing statuses.
function WorkspaceHomeCountsPanel({ modules }: WorkspaceHomeCountsPanelProps): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Module State
          </Typography>
          {modules.map((moduleState) => (
            <Box key={moduleState.key} sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
              <Typography sx={{ color: "text.secondary" }}>{formatModuleKey(moduleState.key)}</Typography>
              <Chip label={`${moduleState.primaryCount} / ${moduleState.attentionCount}`} size="small" variant="outlined" />
            </Box>
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}

interface WorkspaceHomeActivityPanelProps {
  activity: readonly WorkspaceHomeActivity[];
  moduleByKey: ReadonlyMap<string, WorkspaceHomeModule>;
}

// Renders API-owned recent activity rows.
function WorkspaceHomeActivityPanel({ activity, moduleByKey }: WorkspaceHomeActivityPanelProps): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Activity
          </Typography>
          {activity.map((item) => (
            <Box key={`${item.key}-${item.occurredAt}`} sx={{ borderTop: "1px solid", borderColor: "divider", pt: 1.2 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ justifyContent: "space-between" }}>
                <Box>
                  <Typography sx={{ fontWeight: 800 }}>{item.label}</Typography>
                  {item.detail === undefined ? null : <Typography sx={{ color: "text.secondary" }}>{item.detail}</Typography>}
                </Box>
                <Stack direction="row" spacing={0.8} sx={{ alignItems: "center" }}>
                  {item.key === "workspace" ? null : <Chip label={moduleByKey.get(item.key)?.status ?? "unknown"} size="small" variant="outlined" />}
                  <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{item.occurredAt}</Typography>
                </Stack>
              </Stack>
            </Box>
          ))}
        </Stack>
      </CardContent>
    </Card>
  );
}

interface MetricValueProps {
  label: string;
  value: string;
}

// Renders a stable numeric metric cell.
function MetricValue({ label, value }: MetricValueProps): ReactNode {
  return (
    <Box>
      <Typography sx={{ color: "text.secondary", fontSize: "0.78rem", fontWeight: 800, textTransform: "uppercase" }}>{label}</Typography>
      <Typography component="p" variant="h2">
        {value}
      </Typography>
    </Box>
  );
}

// Formats module keys for compact secondary panels.
function formatModuleKey(key: WorkspaceHomeModule["key"]): string {
  const labels: Record<WorkspaceHomeModule["key"], string> = {
    import: "Import",
    roles: "Roles",
    profileBuild: "Profile Build",
    profilePreview: "Profile Preview",
    chat: "Chat",
    trace: "Trace"
  };

  return labels[key];
}
