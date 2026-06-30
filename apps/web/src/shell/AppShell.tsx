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
  CssBaseline,
  Divider,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ThemeProvider,
  Toolbar,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";

import {
  getActiveShellRoute,
  getWorkspaceShellReadModel,
  type ShellSurfaceStatus,
  type WorkspaceShellRoute
} from "./read-model";
import { shellTheme } from "./theme";

const drawerWidth = 264;

const routeIcons: Record<WorkspaceShellRoute["href"], ReactNode> = {
  "/": <DashboardOutlinedIcon fontSize="small" />,
  "/import": <UploadFileIcon fontSize="small" />,
  "/roles": <GroupsOutlinedIcon fontSize="small" />,
  "/profile": <ContactPageIcon fontSize="small" />,
  "/chat": <ChatBubbleOutlineOutlinedIcon fontSize="small" />,
  "/trace": <ManageSearchIcon fontSize="small" />
};

const statusColors: Record<ShellSurfaceStatus, "success" | "warning" | "default"> = {
  ready: "success",
  waiting: "warning",
  blocked: "default"
};

interface AppShellProps {
  activeHref: WorkspaceShellRoute["href"];
  children: ReactNode;
}

// Renders the application frame and active page content.
export function AppShell({ activeHref, children }: AppShellProps): ReactNode {
  const readModel = getWorkspaceShellReadModel();
  const activeRoute = getActiveShellRoute(activeHref);

  return (
    <ThemeProvider theme={shellTheme}>
      <CssBaseline />
      <Box sx={{ minHeight: "100vh", bgcolor: "background.default", display: "flex" }}>
        <AppBar
          elevation={0}
          position="fixed"
          sx={{
            borderBottom: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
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
                  {activeRoute.label}
                </Typography>
              </Box>
              <Chip color={statusColors[activeRoute.status]} label={activeRoute.status} size="small" />
            </Box>
          </Toolbar>
        </AppBar>

        <Drawer
          slotProps={{
            paper: {
              sx: {
                borderRight: "1px solid",
                borderColor: "divider",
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
                  v10 shell
                </Typography>
              </Box>
            </Box>
          </Toolbar>
          <Divider />
          <List sx={{ px: 1.2, py: 1.5 }}>
            {readModel.routes.map((route) => (
              <ListItem key={route.href} disablePadding sx={{ mb: 0.5 }}>
                <ListItemButton
                  LinkComponent={Link}
                  href={route.href}
                  selected={route.href === activeHref}
                  sx={{
                    borderRadius: 2,
                    minHeight: 48
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 38 }}>{routeIcons[route.href]}</ListItemIcon>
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
            {readModel.routes.map((route) => (
              <Button
                key={route.href}
                LinkComponent={Link}
                href={route.href}
                size="small"
                startIcon={routeIcons[route.href]}
                variant={route.href === activeHref ? "contained" : "outlined"}
              >
                {route.label}
              </Button>
            ))}
          </Box>
          {children}
        </Box>
      </Box>
    </ThemeProvider>
  );
}
