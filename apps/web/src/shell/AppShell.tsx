// Shared Observatory shell for PersonaMemory App Router pages.

"use client";

import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import ArrowBackOutlinedIcon from "@mui/icons-material/ArrowBackOutlined";
import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import ContactPageIcon from "@mui/icons-material/ContactPage";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import FileUploadOutlinedIcon from "@mui/icons-material/FileUploadOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import ManageSearchIcon from "@mui/icons-material/ManageSearch";
import PreviewOutlinedIcon from "@mui/icons-material/PreviewOutlined";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Avatar,
  Box,
  Button,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import type { User, WorkspaceHomeModule } from "@persona-memory/contracts";
import { loadSession, logoutAccount } from "../auth/auth-client";
import { useTranslation } from "../i18n/config";
import { LanguageSwitcher } from "../i18n/LanguageSwitcher";
import { loadWorkspace } from "../workspaces/workspace-client";
import {
  invalidateWorkspaceShellIdentity,
  readWorkspaceShellIdentity,
  writeWorkspaceShellIdentity,
  type WorkspaceShellIdentity
} from "../workspaces/workspace-shell-cache";
import { ProfileBuildWarningBadgeView, useProfileBuildWarningRunId } from "./ProfileBuildWarningBadge";

import {
  getActiveShellRoute,
  getWorkspaceShellReadModel,
  type ShellReadModel,
  type ShellRouteKey,
  type ShellSurfaceStatus,
  type WorkspaceShellRoute
} from "./read-model";

const drawerWidth = 260;

const routeIcons: Record<ShellRouteKey, ReactNode> = {
  workbench: <DashboardOutlinedIcon fontSize="small" />,
  workspace: <DashboardOutlinedIcon fontSize="small" />,
  import: <UploadFileIcon fontSize="small" />,
  roles: <GroupsOutlinedIcon fontSize="small" />,
  profileBuild: <ContactPageIcon fontSize="small" />,
  profilePreview: <PreviewOutlinedIcon fontSize="small" />,
  chat: <ChatBubbleOutlineOutlinedIcon fontSize="small" />,
  trace: <ManageSearchIcon fontSize="small" />,
  transferExport: <FileDownloadOutlinedIcon fontSize="small" />,
  transferImport: <FileUploadOutlinedIcon fontSize="small" />
};

const routeAccents: Record<ShellRouteKey, string> = {
  workbench: "#22d3ee",
  workspace: "#22d3ee",
  import: "#10b981",
  roles: "#a855f7",
  profileBuild: "#22d3ee",
  profilePreview: "#ec4899",
  chat: "#22c55e",
  trace: "#f59e0b",
  transferExport: "#38bdf8",
  transferImport: "#fb923c"
};

const statusStyles: Record<ShellSurfaceStatus, { backgroundColor: string; color: string }> = {
  ready: { backgroundColor: "rgba(45, 212, 191, 0.16)", color: "#5eead4" },
  waiting: { backgroundColor: "rgba(251, 191, 36, 0.14)", color: "#fcd34d" },
  blocked: { backgroundColor: "rgba(248, 113, 113, 0.15)", color: "#fca5a5" },
  unknown: { backgroundColor: "rgba(148, 163, 184, 0.14)", color: "#cbd5e1" }
};

const starPoints = buildStarPoints(110);

interface StarPoint {
  animationDelay: string;
  animationDuration: string;
  left: string;
  opacity: string;
  sizePx: string;
  top: string;
}

interface AppShellProps {
  activeRoute: ShellRouteKey;
  children: ReactNode;
  moduleStates?: readonly WorkspaceHomeModule[];
  workspaceDisplayName?: string;
  workspaceId?: string;
}

// Renders the application frame and active page content.
export function AppShell({ activeRoute, children, moduleStates, workspaceDisplayName, workspaceId }: AppShellProps): ReactNode {
  const { t } = useTranslation("common");
  const [loadedIdentity, setLoadedIdentity] = useState<WorkspaceShellIdentity | undefined>(undefined);
  const [workspaceNameLoadFailed, setWorkspaceNameLoadFailed] = useState(false);
  const [sessionUser, setSessionUser] = useState<User | undefined>(undefined);

  // Reads the signed-in user once so the sidebar footer can show real account state instead of placeholder copy.
  useEffect(() => {
    let cancelled = false;
    void loadSession().then((state) => {
      if (!cancelled && state.status === "signed-in") {
        setSessionUser(state.user);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Always revalidates the workspace detail once per mount so the sidebar shows the newest profile commit.
  useEffect(() => {
    if (workspaceId === undefined) {
      setLoadedIdentity(undefined);
      setWorkspaceNameLoadFailed(false);
      return;
    }

    let cancelled = false;
    setLoadedIdentity(undefined);
    setWorkspaceNameLoadFailed(false);
    void loadWorkspace(workspaceId).then((nextState) => {
      if (cancelled) {
        return;
      }
      if (nextState.status === "ready") {
        const identity: WorkspaceShellIdentity = {
          displayName: nextState.workspace.displayName,
          ...(nextState.activeProfile === undefined ? {} : { activeProfile: nextState.activeProfile })
        };
        setLoadedIdentity(identity);
        writeWorkspaceShellIdentity(workspaceId, identity);
        return;
      }
      // A confirmed not-found means the cached identity is stale; drop it so it cannot be revived.
      if (nextState.status === "not-found") {
        invalidateWorkspaceShellIdentity(workspaceId);
      }
      // Other errors keep the cached name (stale-while-error): the fallback below only applies when empty.
      setWorkspaceNameLoadFailed(true);
    });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // Seed from the cache during render (effect seeding still flashes one frame). displayName and
  // activeProfile are read back as one identity object, never as independent fallbacks.
  const cachedIdentity = workspaceId === undefined ? undefined : readWorkspaceShellIdentity(workspaceId);
  const identity = loadedIdentity ?? cachedIdentity;

  const resolvedWorkspaceDisplayName =
    workspaceDisplayName ?? identity?.displayName ?? (workspaceNameLoadFailed ? t("common:shell.workspaceUnavailable") : undefined);
  const readModel = getWorkspaceShellReadModel({
    ...(moduleStates === undefined ? {} : { moduleStates }),
    ...(resolvedWorkspaceDisplayName === undefined ? {} : { workspaceDisplayName: resolvedWorkspaceDisplayName }),
    ...(identity?.activeProfile === undefined ? {} : { activeProfile: identity.activeProfile }),
    ...(workspaceId === undefined ? {} : { workspaceId })
  });
  const activeRouteItem = getActiveShellRoute(activeRoute, readModel);
  // One shared mount-time lookup for the sidebar build-warning badge; both nav surfaces render the same
  // resolved run id instead of each re-fetching (independent of the workspace read-model effect above).
  const buildWarningRunId = useProfileBuildWarningRunId(workspaceId);

  if (readModel.scope === "catalog") {
    return (
      <Box sx={observatoryRootSx}>
        <ObservatoryBackdrop />
        <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, position: "relative", zIndex: 1 }}>
          <CatalogHeaderBar sessionUser={sessionUser} />
          <Box
            component="main"
            data-testid="app-shell-scroll-root"
            sx={{ flex: 1, minHeight: 0, overflowX: "hidden", overflowY: "auto", position: "relative" }}
          >
            {children}
          </Box>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ ...observatoryRootSx, display: "flex" }}>
      <ObservatoryBackdrop />
      <MobileWorkspaceNav activeRoute={activeRouteItem} buildWarningRunId={buildWarningRunId} readModel={readModel} />
      <DesktopWorkspaceSidebar activeRoute={activeRouteItem} buildWarningRunId={buildWarningRunId} readModel={readModel} sessionUser={sessionUser} />
      <Box
        component="main"
        data-testid="app-shell-scroll-root"
        sx={{
          flexGrow: 1,
          height: "100%",
          minHeight: 0,
          minWidth: 0,
          overflowX: "hidden",
          overflowY: "auto",
          position: "relative",
          px: { xs: 2.5, sm: 3, lg: 5.5 },
          py: { xs: 11, md: 4.5 },
          width: { md: `calc(100% - ${drawerWidth}px)` },
          zIndex: 1
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

// Builds deterministic visual-only star positions for the Observatory backdrop.
function buildStarPoints(count: number): readonly StarPoint[] {
  return Array.from({ length: count }, (_, index) => {
    const a = Math.sin(index * 12.9898) * 43758.5453;
    const b = Math.sin(index * 78.233) * 12321.233;
    const c = Math.sin(index * 3.777) * 999;
    const r1 = a - Math.floor(a);
    const r2 = b - Math.floor(b);
    const r3 = c - Math.floor(c);

    return {
      animationDelay: `${Number((r1 * 4).toFixed(2))}s`,
      animationDuration: `${Number((2.5 + r3 * 3).toFixed(1))}s`,
      left: `${(r1 * 100).toFixed(2)}%`,
      opacity: (0.28 + r2 * 0.32).toFixed(6),
      sizePx: `${(1 + r3 * 2).toFixed(5)}px`,
      top: `${(r2 * 100).toFixed(2)}%`
    };
  });
}

// Renders the visual-only starfield and aurora glows behind every Observatory page.
function ObservatoryBackdrop(): ReactNode {
  return (
    <Box aria-hidden="true" sx={{ inset: 0, overflow: "hidden", pointerEvents: "none", position: "fixed", zIndex: 0 }}>
      {starPoints.map((star, index) => (
        <span
          className="pm-star"
          key={`${star.left}-${star.top}-${index}`}
          style={{
            animationDelay: star.animationDelay,
            animationDuration: star.animationDuration,
            height: star.sizePx,
            left: star.left,
            opacity: star.opacity,
            top: star.top,
            width: star.sizePx
          } satisfies CSSProperties}
        />
      ))}
      <Box
        sx={{
          background:
            "radial-gradient(circle at 70% 70%, rgba(34, 211, 238, 0.14) 0%, rgba(45, 212, 191, 0.07) 35%, rgba(5, 7, 15, 0) 70%)",
          bottom: "-18%",
          filter: "blur(10px)",
          height: "70%",
          position: "absolute",
          right: "-12%",
          width: "70%"
        }}
      />
      <Box
        sx={{
          background: "radial-gradient(circle, rgba(168, 85, 247, 0.10) 0%, rgba(5, 7, 15, 0) 70%)",
          height: "48%",
          left: "-12%",
          position: "absolute",
          top: "-12%",
          width: "48%"
        }}
      />
    </Box>
  );
}

// Renders the desktop workspace navigation rail.
function DesktopWorkspaceSidebar({
  activeRoute,
  buildWarningRunId,
  readModel,
  sessionUser
}: {
  activeRoute: WorkspaceShellRoute;
  buildWarningRunId: string | undefined;
  readModel: ShellReadModel;
  sessionUser: User | undefined;
}): ReactNode {
  const { t } = useTranslation("common");
  return (
    <Drawer
      slotProps={{
        paper: {
          sx: {
            bgcolor: "rgba(9, 11, 24, 0.82)",
            backgroundImage: "none",
            backdropFilter: "blur(22px)",
            borderRight: "1px solid rgba(255, 255, 255, 0.10)",
            boxSizing: "border-box",
            color: "text.primary",
            height: "100%",
            overflowY: "auto",
            px: 2,
            py: 2.75,
            width: drawerWidth
          }
        }
      }}
      sx={{
        display: { xs: "none", md: "block" },
        flexShrink: 0,
        width: drawerWidth
      }}
      variant="permanent"
    >
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, pb: 4 }}>
        <BrandMark compact />
        <Button
          LinkComponent={Link}
          href="/workbench"
          startIcon={<ArrowBackOutlinedIcon />}
          sx={{ alignSelf: "flex-start", color: "text.secondary", mb: 1.8, mt: 3.1, px: 0.5 }}
          variant="text"
        >
          {t("common:nav.backToWorkbench")}
        </Button>
        <WorkspaceIdentityCard readModel={readModel} />
        <List sx={{ py: 1.7 }}>
          {readModel.routes.map((route) => (
            <ListItem key={route.href} disablePadding sx={{ mb: 0.65 }}>
              <ListItemButton
                LinkComponent={Link}
                href={route.href}
                selected={route.key === activeRoute.key}
                sx={{
                  alignItems: "center",
                  borderLeft: "2px solid transparent",
                  borderRadius: 2,
                  minHeight: 42,
                  px: 1.4,
                  py: 0.9,
                  "&.Mui-selected": {
                    bgcolor: `${routeAccents[route.key]}24`,
                    borderLeftColor: routeAccents[route.key]
                  },
                  "&.Mui-selected:hover": {
                    bgcolor: `${routeAccents[route.key]}2b`
                  }
                }}
              >
                <ListItemIcon sx={{ color: route.key === activeRoute.key ? routeAccents[route.key] : "#aab2c3", minWidth: 35 }}>{routeIcons[route.key]}</ListItemIcon>
                <ListItemText
                  primary={t(`common:nav.${route.key}`)}
                  slotProps={{
                    primary: { sx: { fontSize: "0.86rem", fontWeight: 800, lineHeight: 1.15 } }
                  }}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
        <Box sx={{ flexGrow: 1 }} />
        <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "flex-start", pb: 1.4, pt: 0.4 }}>
          <LanguageSwitcherWithBuildWarning buildWarningRunId={buildWarningRunId} workspaceId={readModel.workspaceId} />
        </Box>
        <Typography sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)", color: "#6f788b", fontSize: "0.72rem", lineHeight: 1.6, pt: 1.6 }}>
          {t("common:shell.disclaimer")}
        </Typography>
        <ShellAccountFooter sessionUser={sessionUser} />
      </Box>
    </Drawer>
  );
}

// Renders the compact mobile workspace navigation bar.
function MobileWorkspaceNav({
  activeRoute,
  buildWarningRunId,
  readModel
}: {
  activeRoute: WorkspaceShellRoute;
  buildWarningRunId: string | undefined;
  readModel: ShellReadModel;
}): ReactNode {
  const { t } = useTranslation("common");
  return (
    <Box
      sx={{
        bgcolor: "rgba(9, 11, 24, 0.90)",
        backdropFilter: "blur(18px)",
        borderBottom: "1px solid rgba(255, 255, 255, 0.10)",
        display: { xs: "block", md: "none" },
        left: 0,
        position: "fixed",
        right: 0,
        top: 0,
        zIndex: 10
      }}
    >
      <Box sx={{ alignItems: "center", display: "flex", gap: 1.5, justifyContent: "space-between", px: 2, py: 1.25 }}>
        <BrandMark compact />
        <Box sx={{ alignItems: "center", display: "flex", gap: 1 }}>
          <LanguageSwitcherWithBuildWarning buildWarningRunId={buildWarningRunId} compact workspaceId={readModel.workspaceId} />
          <StatusChip status={activeRoute.status} />
        </Box>
      </Box>
      <Box sx={{ display: "flex", gap: 0.75, overflowX: "auto", px: 2, pb: 1.25 }}>
        <Button LinkComponent={Link} href="/workbench" size="small" startIcon={<ArrowBackOutlinedIcon />} variant="outlined">
          {t("common:nav.workbench")}
        </Button>
        {readModel.routes.map((route) => (
          <Button
            key={route.href}
            LinkComponent={Link}
            href={route.href}
            size="small"
            startIcon={routeIcons[route.key]}
            sx={{ flexShrink: 0 }}
            variant={route.key === activeRoute.key ? "contained" : "outlined"}
          >
            {t(`common:nav.${route.key}`)}
          </Button>
        ))}
      </Box>
    </Box>
  );
}

// Renders the language switcher and, when the newest build recorded findings, the read-only amber
// warning badge beside it. The already-resolved run id is passed in (single shared lookup upstream), so
// this is a pure presentational cluster; it is exported so the badge wiring can be asserted statically.
export function LanguageSwitcherWithBuildWarning({
  buildWarningRunId,
  compact = false,
  workspaceId
}: {
  buildWarningRunId: string | undefined;
  compact?: boolean;
  workspaceId: string | undefined;
}): ReactNode {
  return (
    <>
      <LanguageSwitcher compact={compact} />
      {workspaceId !== undefined && buildWarningRunId !== undefined ? (
        <ProfileBuildWarningBadgeView runId={buildWarningRunId} workspaceId={workspaceId} />
      ) : null}
    </>
  );
}

// Renders the catalog-scope header (brand mark + account control) shown before any workspace is selected.
function CatalogHeaderBar({ sessionUser }: { sessionUser: User | undefined }): ReactNode {
  return (
    <Box
      sx={{
        alignItems: "center",
        display: "flex",
        flexShrink: 0,
        gap: 1.5,
        justifyContent: "space-between",
        px: { xs: 2.5, sm: 3, lg: 5.5 },
        py: 2.5
      }}
    >
      <BrandMark compact={false} />
      <Box sx={{ alignItems: "center", display: "flex", gap: 1.1 }}>
        <LanguageSwitcher />
        <Typography noWrap sx={{ color: "#8a93a8", display: { xs: "none", sm: "block" }, fontSize: "0.78rem" }}>
          {sessionUser?.email}
        </Typography>
        <LogoutIconButton />
      </Box>
    </Box>
  );
}

// Renders a route status only when it came from a loaded workspace module read model.
function StatusChip({ status }: { status: ShellSurfaceStatus | undefined }): ReactNode {
  const { t } = useTranslation("common");
  if (status === undefined) {
    return null;
  }

  return <Chip label={t(`common:status.${status}`)} size="small" sx={{ ...statusStyles[status], fontSize: "0.66rem", height: 22 }} />;
}

// Renders the shared PersonaMemory brand lockup.
export function BrandMark({ compact }: { compact: boolean }): ReactNode {
  const { t } = useTranslation("common");
  return (
    <Box sx={{ alignItems: "center", display: "flex", gap: 1.15, minWidth: 0 }}>
      <Box
        aria-hidden="true"
        sx={{
          alignItems: "center",
          background: "linear-gradient(135deg, #14b8a6, #22d3ee)",
          borderRadius: 2.2,
          boxShadow: "0 0 20px rgba(34, 211, 238, 0.48)",
          color: "#05070f",
          display: "flex",
          flexShrink: 0,
          height: compact ? 30 : 36,
          justifyContent: "center",
          width: compact ? 30 : 36
        }}
      >
        <AccountTreeOutlinedIcon fontSize={compact ? "small" : "medium"} />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{
            fontFamily: '"Space Grotesk", Manrope, ui-sans-serif, system-ui, sans-serif',
            fontSize: compact ? "0.94rem" : "1rem",
            fontWeight: 800,
            lineHeight: 1.1
          }}
        >
          {t("common:brand.name")}
        </Typography>
      </Box>
    </Box>
  );
}

// Renders the selected workspace identity without exposing raw identifiers.
function WorkspaceIdentityCard({ readModel }: { readModel: ShellReadModel }): ReactNode {
  const { t } = useTranslation("common");
  const workspaceName = readModel.workspaceName ?? t("common:shell.workspaceLoading");
  const commitNumber = readModel.activeProfileCommitNumber;

  return (
    <Box
      sx={{
        background: "rgba(255, 255, 255, 0.04)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        borderRadius: 2.5,
        mb: 1,
        minHeight: 60,
        p: 1.35
      }}
    >
      <Typography noWrap sx={{ fontWeight: 900 }} title={workspaceName}>
        {workspaceName}
      </Typography>
      <Typography noWrap sx={{ color: "text.secondary", fontSize: "0.74rem", mt: 0.35 }}>
        {commitNumber === undefined ? t("common:shell.profileNone") : t("common:shell.profileCommit", { number: commitNumber })}
      </Typography>
    </Box>
  );
}

// Renders the signed-in account footer with a real session-revoking logout action.
function ShellAccountFooter({ sessionUser }: { sessionUser: User | undefined }): ReactNode {
  const { t } = useTranslation("common");
  const email = sessionUser?.email;
  const initials = email === undefined ? "?" : email.slice(0, 2).toUpperCase();

  return (
    <Box
      sx={{
        alignItems: "center",
        background: "rgba(255, 255, 255, 0.03)",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        borderRadius: 2,
        display: "flex",
        gap: 1.1,
        mt: 1.4,
        p: 1.15
      }}
    >
      <Avatar
        sx={{
          background: "linear-gradient(135deg, #64748b, #334155)",
          color: "#F5F7FB",
          fontFamily: '"Space Grotesk", Manrope, ui-sans-serif, system-ui, sans-serif',
          fontSize: "0.72rem",
          fontWeight: 800,
          height: 32,
          width: 32
        }}
      >
        {initials}
      </Avatar>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ color: "#8a93a8", fontSize: "0.72rem", lineHeight: 1.35 }}>
          {email ?? t("common:account.signedOut")}
        </Typography>
      </Box>
      <LogoutIconButton />
    </Box>
  );
}

// Renders the shared logout action, revoking the session and returning to the signed-out entry point.
function LogoutIconButton(): ReactNode {
  const { t } = useTranslation("common");
  async function handleLogout(): Promise<void> {
    await logoutAccount();
    window.location.assign("/landing");
  }

  return (
    <IconButton
      aria-label={t("common:account.logOut")}
      onClick={() => {
        void handleLogout();
      }}
      size="small"
      sx={{
        border: "1px solid rgba(255, 255, 255, 0.10)",
        borderRadius: 1.2,
        color: "#AAB2C3",
        flexShrink: 0,
        height: 28,
        width: 28
      }}
      title={t("common:account.logOut")}
    >
      <LogoutOutlinedIcon sx={{ fontSize: 15 }} />
    </IconButton>
  );
}

const observatoryRootSx = {
  background: "linear-gradient(135deg, #05070f 0%, #090b18 55%, #0e1024 100%)",
  color: "text.primary",
  height: "100vh",
  overflow: "hidden",
  position: "relative",
  "@supports (height: 100dvh)": {
    height: "100dvh"
  }
} as const;
