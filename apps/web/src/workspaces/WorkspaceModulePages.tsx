// Client-rendered workspace-scoped display-only module pages.

"use client";

import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import RuleIcon from "@mui/icons-material/Rule";
import {
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import type { ReactNode } from "react";

import { AppShell } from "../shell/AppShell";
import { getWorkspaceShellReadModel } from "../shell/read-model";

interface WorkspaceModulePageProps {
  workspaceId: string;
}

// Renders read-only role class shell state inside a workspace.
export function WorkspaceRolesPage({ workspaceId }: WorkspaceModulePageProps): ReactNode {
  const readModel = getWorkspaceShellReadModel({ workspaceId });

  return (
    <AppShell activeRoute="roles" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Role Registry
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Workspace roles stay separate from source speakers and profile identity facts.
          </Typography>
        </Stack>

        <Grid container spacing={2}>
          {readModel.roleItems.map((role) => (
            <Grid key={role.profileClass} size={{ xs: 12, md: 4 }}>
              <Card sx={{ height: "100%" }}>
                <CardContent>
                  <Stack spacing={1.4}>
                    <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
                      <Typography component="h3" variant="h3">
                        {role.label}
                      </Typography>
                      <Chip label={role.profileClass} size="small" />
                    </Box>
                    <Typography sx={{ color: "text.secondary" }}>{role.status}</Typography>
                    <Typography sx={{ fontWeight: 800 }}>{role.sourceCount} sources</Typography>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Stack>
    </AppShell>
  );
}

// Renders read-only PersonaDocument domain shell state inside a workspace.
export function WorkspaceProfilePage({ workspaceId }: WorkspaceModulePageProps): ReactNode {
  const readModel = getWorkspaceShellReadModel({ workspaceId });

  return (
    <AppShell activeRoute="profile" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Profile Review
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            PersonaDocument domains are read surfaces backed by active target versions.
          </Typography>
        </Stack>

        <Grid container spacing={2}>
          {readModel.profileDomains.map((domain) => (
            <Grid key={domain.domain} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card sx={{ height: "100%" }}>
                <CardContent>
                  <Stack spacing={1.4}>
                    <Typography component="h3" variant="h3">
                      {domain.domain}
                    </Typography>
                    <Typography sx={{ color: "text.secondary" }}>{domain.state}</Typography>
                    <Chip label={`${domain.sectionCount} sections`} size="small" sx={{ alignSelf: "flex-start" }} />
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Stack>
    </AppShell>
  );
}

// Renders read-only Persona Chat shell state inside a workspace.
export function WorkspaceChatPage({ workspaceId }: WorkspaceModulePageProps): ReactNode {
  const { chatState } = getWorkspaceShellReadModel({ workspaceId });

  return (
    <AppShell activeRoute="chat" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Persona Chat
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Chat output will be gated by profile block retrieval and a locked reply-status toolcall.
          </Typography>
        </Stack>

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Card sx={{ height: "100%" }}>
              <CardContent>
                <Stack spacing={1.4}>
                  <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1 }}>
                    <ChatBubbleOutlineOutlinedIcon color="primary" fontSize="small" />
                    <Typography component="h3" variant="h3">
                      Target
                    </Typography>
                  </Box>
                  <Typography sx={{ color: "text.secondary" }}>{chatState.targetLabel}</Typography>
                  <Chip label={chatState.activeVersion} size="small" sx={{ alignSelf: "flex-start" }} />
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <Card sx={{ height: "100%" }}>
              <CardContent>
                <Stack spacing={1.4}>
                  <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1 }}>
                    <RuleIcon color="secondary" fontSize="small" />
                    <Typography component="h3" variant="h3">
                      Reply Gate
                    </Typography>
                  </Box>
                  <Typography sx={{ color: "text.secondary" }}>{chatState.toolState}</Typography>
                  <Chip label={chatState.replyStatus} size="small" sx={{ alignSelf: "flex-start" }} />
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  );
}
