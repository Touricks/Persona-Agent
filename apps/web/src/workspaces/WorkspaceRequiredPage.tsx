// Clear blocker page for root-level module routes without a selected workspace.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import {
  Alert,
  Button,
  Card,
  CardContent,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";

import { AppShell } from "../shell/AppShell";

interface WorkspaceRequiredPageProps {
  surfaceName: string;
}

// Renders a root-level module blocker that sends users back to the Workbench.
export function WorkspaceRequiredPage({ surfaceName }: WorkspaceRequiredPageProps): ReactNode {
  return (
    <AppShell activeRoute="workbench">
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Alert severity="info">
              <Stack spacing={0.5}>
                <Typography sx={{ fontWeight: 800 }}>Select a workspace first</Typography>
                <Typography>{surfaceName} is only available inside a durable workspace.</Typography>
              </Stack>
            </Alert>
            <Typography sx={{ color: "text.secondary", maxWidth: 720 }}>
              Open a workspace from the Workbench catalog, then use the workspace-scoped navigation for Import, Roles, Profile, Chat, and Trace.
            </Typography>
            <Button LinkComponent={Link} href="/workbench" startIcon={<ArrowBackIcon />} sx={{ alignSelf: "flex-start" }} variant="contained">
              Back to Workbench
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </AppShell>
  );
}
