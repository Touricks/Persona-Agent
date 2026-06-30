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
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { AppShell } from "../shell/AppShell";
import { getWorkspaceShellReadModel } from "../shell/read-model";
import { loadWorkspace, type WorkspaceDetailState } from "./workspace-client";

interface WorkspaceControlPageProps {
  initialState?: WorkspaceDetailState;
  workspaceId: string;
}

// Renders the workspace detail route after loading the workspace by route param.
export function WorkspaceControlPage({ initialState, workspaceId }: WorkspaceControlPageProps): ReactNode {
  const [workspaceState, setWorkspaceState] = useState<WorkspaceDetailState>(initialState ?? { status: "loading" });
  const workspaceDisplayName = workspaceState.status === "ready" ? workspaceState.workspace.displayName : undefined;
  const readModel = getWorkspaceShellReadModel({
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
      const nextState = await loadWorkspace(workspaceId);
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
      workspaceId={workspaceId}
      {...(workspaceDisplayName === undefined ? {} : { workspaceDisplayName })}
    >
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Workspace Control
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Durable workspace state enters through source import, role binding, profile versioning, Persona Chat, and trace read models.
          </Typography>
        </Stack>

        {renderWorkspaceState(workspaceState, workspaceId)}

        {workspaceState.status === "ready" ? (
          <Grid container spacing={2}>
            {readModel.routes.slice(1).map((route) => (
              <Grid key={route.href} size={{ xs: 12, sm: 6, lg: 3 }}>
                <Card sx={{ height: "100%" }}>
                  <CardContent>
                    <Stack spacing={2} sx={{ height: "100%" }}>
                      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
                        <Typography component="h3" variant="h3">
                          {route.label}
                        </Typography>
                        <Chip label={route.status} size="small" />
                      </Box>
                      <Typography sx={{ color: "text.secondary", minHeight: 48 }}>{route.description}</Typography>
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
              </Grid>
            ))}
          </Grid>
        ) : null}
      </Stack>
    </AppShell>
  );
}

// Renders loading, not-found, error, and workspace metadata states.
function renderWorkspaceState(workspaceState: WorkspaceDetailState, workspaceId: string): ReactNode {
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
    <Card>
      <CardContent>
        <Stack spacing={0.8}>
          <Typography component="h3" variant="h3">
            {workspaceState.workspace.displayName}
          </Typography>
          <Typography sx={{ color: "text.secondary", wordBreak: "break-word" }}>{workspaceState.workspace.id}</Typography>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 0.8 }}>
            <Chip label={`createdAt ${workspaceState.workspace.createdAt}`} size="small" />
            <Chip label={`updatedAt ${workspaceState.workspace.updatedAt}`} size="small" />
            <Chip label={`lastActivityAt ${workspaceState.workspace.lastActivityAt}`} size="small" />
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}
