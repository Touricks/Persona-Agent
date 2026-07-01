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
