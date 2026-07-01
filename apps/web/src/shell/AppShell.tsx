// Shared MUI shell for PersonaMemory App Router pages.

"use client";

import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import ContactPageIcon from "@mui/icons-material/ContactPage";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import ManageSearchIcon from "@mui/icons-material/ManageSearch";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  AppBar,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import type { WorkspaceHomeModule } from "@persona-memory/contracts";

import {
  getActiveShellRoute,
  getWorkspaceShellReadModel,
  type ShellRouteKey,
  type ShellSurfaceStatus
} from "./read-model";

const drawerWidth = 264;

const routeIcons: Record<ShellRouteKey, ReactNode> = {
  workbench: <DashboardOutlinedIcon fontSize="small" />,
  workspace: <DashboardOutlinedIcon fontSize="small" />,
  import: <UploadFileIcon fontSize="small" />,
  roles: <GroupsOutlinedIcon fontSize="small" />,
  profileBuild: <ContactPageIcon fontSize="small" />,
  profilePreview: <DashboardOutlinedIcon fontSize="small" />,
  chat: <ChatBubbleOutlineOutlinedIcon fontSize="small" />,
  trace: <ManageSearchIcon fontSize="small" />
};

const statusColors: Record<ShellSurfaceStatus, "success" | "warning" | "default"> = {
  ready: "success",
  waiting: "warning",
  blocked: "default",
  unknown: "default"
};

interface AppShellProps {
  activeRoute: ShellRouteKey;
  children: ReactNode;
  moduleStates?: readonly WorkspaceHomeModule[];
  workspaceDisplayName?: string;
  workspaceId?: string;
}

// Renders the application frame and active page content.
export function AppShell({ activeRoute, children, moduleStates, workspaceDisplayName, workspaceId }: AppShellProps): ReactNode {
  const readModel = getWorkspaceShellReadModel({
    ...(moduleStates === undefined ? {} : { moduleStates }),
    ...(workspaceDisplayName === undefined ? {} : { workspaceDisplayName }),
    ...(workspaceId === undefined ? {} : { workspaceId })
  });
  const activeRouteItem = getActiveShellRoute(activeRoute, readModel);

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", display: "flex" }}>
        <AppBar
          elevation={0}
          position="fixed"
          sx={{
            borderBottom: "1px solid",
            borderColor: "divider",
            bgcolor: "rgba(9, 12, 25, 0.9)",
            backdropFilter: "blur(18px)",
            color: "text.primary",
            ml: { md: `${drawerWidth}px` },
            width: { md: `calc(100% - ${drawerWidth}px)` }
          }}
        >
          <Toolbar sx={{ minHeight: 64 }}>
            <Box
              sx={{
                alignItems: { xs: "flex-start", sm: "center" },
                display: "flex",
                flexDirection: { xs: "column", sm: "row" },
                gap: 1,
                justifyContent: "space-between",
                width: "100%"
              }}
            >
              <Box>
                <Typography component="p" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
                  {readModel.routeSummary}
                </Typography>
                <Typography component="h1" variant="h2">
                  {activeRouteItem.label}
                </Typography>
              </Box>
              <Chip color={statusColors[activeRouteItem.status]} label={activeRouteItem.status} size="small" />
            </Box>
          </Toolbar>
        </AppBar>

        <Drawer
          slotProps={{
            paper: {
              sx: {
                borderRight: "1px solid",
                borderColor: "divider",
                bgcolor: "background.paper",
                width: drawerWidth
              }
            }
          }}
          variant="permanent"
          sx={{
            display: { xs: "none", md: "block" },
            flexShrink: 0,
            width: drawerWidth
          }}
        >
          <Toolbar sx={{ minHeight: 64 }}>
            <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1.2 }}>
              <Box
                aria-hidden="true"
                sx={{
                  alignItems: "center",
                  bgcolor: "primary.main",
                  borderRadius: 2,
                  color: "primary.contrastText",
                  display: "flex",
                  height: 36,
                  justifyContent: "center",
                  width: 36
                }}
              >
                <MenuBookIcon fontSize="small" />
              </Box>
              <Box>
                <Typography component="p" sx={{ fontWeight: 800, lineHeight: 1.1 }}>
                  {readModel.workspaceName}
                </Typography>
                <Typography component="p" sx={{ color: "text.secondary", fontSize: "0.76rem" }}>
                  {readModel.scope === "workspace" && readModel.workspaceId !== undefined ? "Workspace scope" : "Observatory"}
                </Typography>
              </Box>
            </Box>
          </Toolbar>
          <Divider />
          <List sx={{ px: 1.2, py: 1.5 }}>
            {readModel.scope === "workspace" ? (
              <ListItem disablePadding sx={{ mb: 1 }}>
                <ListItemButton
                  LinkComponent={Link}
                  href="/"
                  sx={{
                    borderRadius: 2,
                    minHeight: 44
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 38 }}>{routeIcons.workbench}</ListItemIcon>
                  <ListItemText
                    primary="Back to Workbench"
                    slotProps={{
                      primary: { sx: { fontWeight: 800 } }
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ) : null}
            {readModel.routes.map((route) => (
              <ListItem key={route.href} disablePadding sx={{ mb: 0.5 }}>
                <ListItemButton
                  LinkComponent={Link}
                  href={route.href}
                  selected={route.key === activeRouteItem.key}
                  sx={{
                    borderRadius: 2,
                    minHeight: 48,
                    "&.Mui-selected": {
                      bgcolor: "rgba(86, 139, 255, 0.18)"
                    }
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 38 }}>{routeIcons[route.key]}</ListItemIcon>
                  <ListItemText
                    primary={route.label}
                    secondary={route.description}
                    slotProps={{
                      primary: { sx: { fontWeight: 800 } },
                      secondary: {
                        noWrap: true,
                        sx: { color: "text.secondary", fontSize: "0.76rem" }
                      }
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Drawer>

        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            px: { xs: 2, sm: 3, lg: 4 },
            py: 3,
            pt: { xs: 12, sm: 10 },
            width: { md: `calc(100% - ${drawerWidth}px)` }
          }}
        >
          <Box sx={{ display: { xs: "flex", md: "none" }, flexDirection: "row", flexWrap: "wrap", gap: 1, mb: 2 }}>
            {readModel.scope === "workspace" ? (
              <Button LinkComponent={Link} href="/" size="small" startIcon={routeIcons.workbench} variant="outlined">
                Workbench
              </Button>
            ) : null}
            {readModel.routes.map((route) => (
              <Button
                key={route.href}
                LinkComponent={Link}
                href={route.href}
                size="small"
                startIcon={routeIcons[route.key]}
                variant={route.key === activeRouteItem.key ? "contained" : "outlined"}
              >
                {route.label}
              </Button>
            ))}
          </Box>
          {children}
        </Box>
      </Box>
  );
}
