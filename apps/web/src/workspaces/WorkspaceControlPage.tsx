// Client-rendered workspace home shell with workspace-scoped module links.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import ContactPageIcon from "@mui/icons-material/ContactPage";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import ManageSearchIcon from "@mui/icons-material/ManageSearch";
import PreviewOutlinedIcon from "@mui/icons-material/PreviewOutlined";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { WorkspaceHomeActivity, WorkspaceHomeModule, WorkspaceHomeNextAction } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { getWorkspaceShellReadModel } from "../shell/read-model";
import { ScrollFillPane } from "../shell/ScrollFillPane";
import { loadWorkspaceHomeSummary, type WorkspaceHomeState } from "./workspace-client";

interface WorkspaceControlPageProps {
  initialState?: WorkspaceHomeState;
  workspaceId: string;
}

const moduleVisuals: Record<WorkspaceHomeModule["key"], { accent: string; gradient: string; icon: ReactNode }> = {
  import: {
    accent: "#2dd4bf",
    gradient: "linear-gradient(135deg, #10b981, #3b82f6)",
    icon: <UploadFileIcon fontSize="small" />
  },
  roles: {
    accent: "#d8b4fe",
    gradient: "linear-gradient(135deg, #8b5cf6, #f59e0b)",
    icon: <GroupsOutlinedIcon fontSize="small" />
  },
  profileBuild: {
    accent: "#67e8f9",
    gradient: "linear-gradient(135deg, #22d3ee, #a855f7)",
    icon: <ContactPageIcon fontSize="small" />
  },
  profilePreview: {
    accent: "#f9a8d4",
    gradient: "linear-gradient(135deg, #3b82f6, #ec4899)",
    icon: <PreviewOutlinedIcon fontSize="small" />
  },
  chat: {
    accent: "#86efac",
    gradient: "linear-gradient(135deg, #22c55e, #2dd4bf)",
    icon: <ChatBubbleOutlineOutlinedIcon fontSize="small" />
  },
  trace: {
    accent: "#fcd34d",
    gradient: "linear-gradient(135deg, #f59e0b, #ef4444)",
    icon: <ManageSearchIcon fontSize="small" />
  },
  transferExport: {
    accent: "#38bdf8",
    gradient: "linear-gradient(135deg, #0ea5e9, #6366f1)",
    icon: <FileDownloadOutlinedIcon fontSize="small" />
  },
  transferImport: {
    accent: "#fb923c",
    gradient: "linear-gradient(135deg, #f97316, #eab308)",
    icon: <FileUploadOutlinedIcon fontSize="small" />
  }
};

// Renders the workspace detail route after loading the workspace by route param.
export function WorkspaceControlPage({ initialState, workspaceId }: WorkspaceControlPageProps): ReactNode {
  const { t } = useTranslation("workspace");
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
      {renderWorkspaceState(t, workspaceState, workspaceId, readModel.routes)}
    </AppShell>
  );
}

// Renders loading, not-found, error, and workspace metadata states.
function renderWorkspaceState(
  t: TFunction<"workspace">,
  workspaceState: WorkspaceHomeState,
  workspaceId: string,
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"]
): ReactNode {
  if (workspaceState.status === "loading") {
    return (
      <Box sx={{ ...glassPanelSx, maxWidth: 520 }}>
        <Stack direction="row" spacing={1.2} sx={{ alignItems: "center" }}>
          <CircularProgress size={20} />
          <Typography>{t("state.loading")}</Typography>
        </Stack>
      </Box>
    );
  }

  if (workspaceState.status === "not-found") {
    return (
      <Alert severity="warning">
        <Stack spacing={1}>
          <Typography sx={{ fontWeight: 800 }}>{t("state.notFoundTitle")}</Typography>
          <Typography>{workspaceState.message}</Typography>
          <Button LinkComponent={Link} href="/workbench" sx={{ alignSelf: "flex-start" }} variant="outlined">
            {t("common:nav.backToWorkbench")}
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
          {workspaceState.statusCode === undefined ? null : (
            <Typography>{t("state.status", { code: workspaceState.statusCode })}</Typography>
          )}
        </Stack>
      </Alert>
    );
  }

  return <WorkspaceHomeReadyState routes={routes} state={workspaceState} />;
}

interface WorkspaceHomeReadyStateProps {
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"];
  state: Extract<WorkspaceHomeState, { status: "ready" }>;
}

// Renders the API-backed Workspace Home dashboard state.
function WorkspaceHomeReadyState({ routes, state }: WorkspaceHomeReadyStateProps): ReactNode {
  const { t } = useTranslation("workspace");
  const action = state.summary.nextActions[0];
  const sourceCount = state.summary.counts.sourceDocumentCount;
  const targetCount = state.summary.counts.targetRoleCount;

  return (
    <PageScrollShell
      bodySx={{ display: "flex", flexDirection: "column" }}
      header={
        <Stack spacing={0.85} sx={{ maxWidth: { md: 560 } }}>
          <Typography component="h1" data-testid="workspace-home-title" sx={{ fontSize: { xs: "2rem", md: "28px" }, letterSpacing: 0, lineHeight: 1.15 }} variant="h1">
            {state.summary.workspace.displayName}
          </Typography>
          <Box sx={{ color: "text.secondary", display: "flex", flexWrap: "wrap", fontSize: "0.84rem", gap: "6px 10px" }}>
            <span>{t("home.meta.created", { date: formatDisplayDate(state.summary.workspace.createdAt) })}</span>
            <span>{t("home.meta.lastEdited", { date: formatDisplayDate(state.summary.workspace.updatedAt) })}</span>
            <span>
              {t("home.meta.countUnit", {
                count: sourceCount,
                unit: sourceCount === 1 ? t("home.meta.sourceUnitOne") : t("home.meta.sourceUnitOther")
              })}
            </span>
            <span>
              {t("home.meta.countUnit", {
                count: targetCount,
                unit: targetCount === 1 ? t("home.meta.personaUnitOne") : t("home.meta.personaUnitOther")
              })}
            </span>
          </Box>
        </Stack>
      }
      screenLabel="Workspace Home"
    >
      <Box
        sx={{
          alignItems: "center",
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          flexShrink: 0,
          gap: { xs: 0, md: 2 },
          mb: { xs: 3, md: 2 },
          pt: { xs: 3, md: 0 },
          textAlign: { xs: "center", md: "left" }
        }}
      >
        <Box sx={{ display: { md: "none" } }}>
          <OrbitalWorkspaceMark name={state.summary.workspace.displayName} />
        </Box>
        <Box sx={{ display: { xs: "none", md: "block" }, flexShrink: 0 }}>
          <OrbitalWorkspaceMark name={state.summary.workspace.displayName} size={72} />
        </Box>
        <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", mt: { xs: 0.9, md: 0 } }}>{t("home.tagline")}</Typography>
      </Box>

      <ScrollFillPane as="stack" fillMode="flex" spacing={2}>
        <Box data-testid="workspace-home-module-grid" sx={{ display: "grid", flexShrink: 0, gap: 1.5, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          {state.summary.modules.map((moduleState) => {
            const route = routes.find((item) => item.key === moduleState.key);
            if (route === undefined) {
              return null;
            }

            return <WorkspaceHomeModuleCard key={moduleState.key} moduleState={moduleState} route={route} />;
          })}
        </Box>

        <Box data-testid="workspace-home-activity">
          <WorkspaceHomeActivityPanel activity={state.summary.activity} nextAction={action} routes={routes} workspaceId={state.summary.workspace.id} />
        </Box>
      </ScrollFillPane>
    </PageScrollShell>
  );
}

interface NextActionActivityRowProps {
  action: WorkspaceHomeNextAction;
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"];
}

interface WorkspaceHomeModuleCardProps {
  moduleState: WorkspaceHomeModule;
  route: ReturnType<typeof getWorkspaceShellReadModel>["routes"][number];
}

// Renders one module card with API-owned status and counts.
function WorkspaceHomeModuleCard({ moduleState, route }: WorkspaceHomeModuleCardProps): ReactNode {
  const visual = moduleVisuals[moduleState.key];

  return (
    <Box
      component={Link}
      data-testid={`workspace-module-${route.key}`}
      href={route.href}
      sx={{
        ...glassPanelSx,
        borderColor: `${visual.accent}42`,
        color: "inherit",
        minHeight: 148,
        p: { xs: 2, md: 1.75 },
        textDecoration: "none",
        transition: "transform 160ms ease, border-color 160ms ease, box-shadow 160ms ease",
        "&:hover": {
          borderColor: `${visual.accent}66`,
          boxShadow: `0 0 26px ${visual.accent}24, 0 18px 46px rgba(0, 0, 0, 0.36)`,
          transform: "translateY(-3px)"
        }
      }}
    >
      <Stack spacing={1.2} sx={{ height: "100%" }}>
        <Box
          aria-hidden="true"
          sx={{
            alignItems: "center",
            background: visual.gradient,
            borderRadius: 2.2,
            color: "#05070f",
            display: "flex",
            flexShrink: 0,
            height: 32,
            justifyContent: "center",
            mb: 0.25,
            width: 32
          }}
        >
          {visual.icon}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h3" sx={{ fontSize: "1rem" }} variant="h3">
            {route.label}
          </Typography>
          <Typography
            sx={{
              color: "text.secondary",
              display: "-webkit-box",
              lineHeight: 1.45,
              overflow: "hidden",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: 2
            }}
          >
            {route.description}
          </Typography>
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <ModuleStatusPill accent={visual.accent} status={moduleState.status} />
      </Stack>
    </Box>
  );
}

interface WorkspaceHomeActivityPanelProps {
  activity: readonly WorkspaceHomeActivity[];
  nextAction: WorkspaceHomeNextAction | undefined;
  routes: ReturnType<typeof getWorkspaceShellReadModel>["routes"];
  workspaceId: string;
}

// Renders API-owned recent activity rows.
function WorkspaceHomeActivityPanel({ activity, nextAction, routes, workspaceId }: WorkspaceHomeActivityPanelProps): ReactNode {
  const { t } = useTranslation("workspace");
  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(255, 255, 255, 0.10)", flexShrink: 0, p: { xs: 2, md: 1.75 } }}>
      <Stack spacing={1}>
        <Box sx={{ alignItems: "center", display: "flex", gap: 1.5, justifyContent: "space-between" }}>
          <Typography component="h2" sx={{ color: "#8a93a8", fontSize: "0.76rem", fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase" }}>
            {t("home.activity.title")}
          </Typography>
          <Button
            LinkComponent={Link}
            endIcon={<ArrowForwardIcon />}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
            size="small"
            sx={{ color: "#fbbf24", px: 0.25 }}
            variant="text"
          >
            {t("home.activity.viewFullTrace")}
          </Button>
        </Box>
        {nextAction === undefined ? null : <NextActionActivityRow action={nextAction} routes={routes} />}
        {activity.length === 0 ? (
          <Typography sx={{ color: "text.secondary", py: 0.5 }}>{t("home.activity.empty")}</Typography>
        ) : (
          <ExpandableListSection
            count={activity.length}
            dialogTitle={t("home.activity.title")}
            latest={(() => {
              const newestActivity = selectNewestActivity(activity);
              return newestActivity === undefined ? null : <WorkspaceActivityRow item={newestActivity} />;
            })()}
          >
            <Stack spacing={0}>
              {activity.map((item) => (
                <WorkspaceActivityRow item={item} key={`${item.key}-${item.occurredAt}`} />
              ))}
            </Stack>
          </ExpandableListSection>
        )}
      </Stack>
    </Box>
  );
}

// Returns the most recent activity entry for the collapsed view.
function selectNewestActivity(activity: readonly WorkspaceHomeActivity[]): WorkspaceHomeActivity | undefined {
  return [...activity].sort((left, right) => right.occurredAt.localeCompare(left.occurredAt))[0];
}

// Renders one recent-activity row shared by the collapsed view and the expanded dialog.
function WorkspaceActivityRow({ item }: { item: WorkspaceHomeActivity }): ReactNode {
  return (
    <Box sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.06)", py: 0.65 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { xs: "flex-start", sm: "baseline" } }}>
        <Typography sx={{ color: "#5a6478", flexShrink: 0, fontSize: "0.84rem", minWidth: 74 }}>{formatDisplayDate(item.occurredAt)}</Typography>
        <Typography sx={{ color: "#c7cede", fontWeight: 800 }}>{item.label}</Typography>
        {item.detail === undefined ? null : <Typography sx={{ color: "text.secondary" }}>{item.detail}</Typography>}
      </Stack>
    </Box>
  );
}

// Renders the API-selected next action inside the activity panel instead of the orbital hub.
function NextActionActivityRow({ action, routes }: NextActionActivityRowProps): ReactNode {
  const { t } = useTranslation("workspace");
  const route = routes.find((item) => item.key === action.key);

  return (
    <Box sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.06)", py: 0.65 }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ alignItems: { xs: "flex-start", sm: "baseline" } }}>
        <Typography sx={{ color: "#5a6478", flexShrink: 0, fontSize: "0.84rem", minWidth: 74 }}>{t("home.activity.next")}</Typography>
        <Typography sx={{ color: "#c7cede", fontWeight: 800 }}>{action.label}</Typography>
        <Typography sx={{ color: "text.secondary", flex: 1 }}>{action.reason}</Typography>
        {route === undefined ? null : (
          <Button LinkComponent={Link} href={route.href} size="small" sx={{ color: "#67e8f9", flexShrink: 0, px: 0.25 }} variant="text">
            {t("home.activity.open", { label: route.label })}
          </Button>
        )}
      </Stack>
    </Box>
  );
}

// Renders a compact status pill from API-owned module status text.
function ModuleStatusPill({ accent, status }: { accent: string; status: WorkspaceHomeModule["status"] }): ReactNode {
  return (
    <Box
      component="span"
      sx={{
        alignItems: "center",
        alignSelf: "flex-start",
        bgcolor: `${accent}22`,
        borderRadius: 999,
        color: accent,
        display: "inline-flex",
        fontSize: "0.72rem",
        fontWeight: 900,
        gap: 0.75,
        px: 1.2,
        py: 0.45
      }}
    >
      <Box component="span" sx={{ bgcolor: accent, borderRadius: "50%", height: 6, width: 6 }} />
      {status}
    </Box>
  );
}

// Renders the orbital workspace emblem from durable display name only; size scales the whole mark so the
// desktop hero can stay compact (module grid first row above the fold) while xs keeps the full emblem.
function OrbitalWorkspaceMark({ name, size = 132 }: { name: string; size?: number }): ReactNode {
  const coreSize = Math.round(size * (88 / 132));
  const innerInset = Math.round(size * (26 / 132));

  return (
    <Box aria-hidden="true" sx={{ height: size, mx: { xs: "auto", md: 0 }, position: "relative", width: size }}>
      <Box sx={{ border: "1px solid rgba(45, 212, 191, 0.18)", borderRadius: "50%", inset: innerInset, position: "absolute" }} />
      <Box sx={{ border: "1px solid rgba(45, 212, 191, 0.10)", borderRadius: "50%", inset: 0, position: "absolute" }} />
      <OrbitDot color="#67e8f9" left="50%" top="17%" />
      <OrbitDot color="#d8b4fe" left="85%" top="42%" />
      <OrbitDot color="#86efac" left="20%" top="63%" />
      <Box
        sx={{
          alignItems: "center",
          background: "radial-gradient(circle at 35% 35%, #2dd4bf, #0a4a45)",
          borderRadius: "50%",
          boxShadow: "0 0 42px rgba(45, 212, 191, 0.44)",
          color: "#05070f",
          display: "flex",
          fontSize: size >= 120 ? "1.25rem" : "0.95rem",
          fontWeight: 900,
          height: coreSize,
          justifyContent: "center",
          left: "50%",
          position: "absolute",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: coreSize
        }}
      >
        {workspaceInitials(name)}
      </Box>
    </Box>
  );
}

// Renders one static orbital dot.
function OrbitDot({ color, left, top }: { color: string; left: string; top: string }): ReactNode {
  return (
    <Box
      sx={{
        bgcolor: color,
        borderRadius: "50%",
        boxShadow: `0 0 12px ${color}`,
        height: 10,
        left,
        position: "absolute",
        top,
        transform: "translate(-50%, -50%)",
        width: 10
      }}
    />
  );
}

// Returns stable initials for visual workspace identity only.
function workspaceInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials = words.length >= 2 ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}` : name.slice(0, 2);

  return initials.toUpperCase() || "PM";
}

// Formats ISO timestamps as stable UTC display dates.
function formatDisplayDate(value: string): string {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return "Unknown";
  }

  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    year: "numeric"
  }).format(new Date(timestamp));
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(34, 211, 238, 0.20)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 3 }
} as const;
