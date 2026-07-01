// Workspace Profile Preview placeholder for the split Profile module.
"use client";

import {
  Alert,
  Card,
  CardContent,
  Stack,
  Typography
} from "@mui/material";
import type { ReactNode } from "react";
import { AppShell } from "../shell/AppShell";

interface ProfilePreviewPlaceholderPageProps {
  workspaceId: string;
}

// Renders the Phase 1 empty state without implementing the PersonaDocument dashboard.
export function ProfilePreviewPlaceholderPage({ workspaceId }: ProfilePreviewPlaceholderPageProps): ReactNode {
  return (
    <AppShell activeRoute="profilePreview" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Profile Preview
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Active five-domain PersonaDocument preview surface.
          </Typography>
        </Stack>

        <Card>
          <CardContent>
            <Alert severity="info">Preview will appear after a successful PersonaDocument version exists.</Alert>
          </CardContent>
        </Card>
      </Stack>
    </AppShell>
  );
}
