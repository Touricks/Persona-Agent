// Workspace Profile index page that keeps old /profile links compatible.
"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import {
  Button,
  Card,
  CardContent,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppShell } from "../shell/AppShell";

interface ProfileRouteIndexPageProps {
  workspaceId: string;
}

// Renders compatibility links for the split Profile Build and Profile Preview routes.
export function ProfileRouteIndexPage({ workspaceId }: ProfileRouteIndexPageProps): ReactNode {
  const encodedWorkspaceId = encodeURIComponent(workspaceId);

  return (
    <AppShell activeRoute="profileBuild" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Profile
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Profile is split into workflow explainability and saved Persona profile preview surfaces.
          </Typography>
        </Stack>

        <Card>
          <CardContent>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
              <Button
                LinkComponent={Link}
                endIcon={<ArrowForwardIcon />}
                href={`/workspaces/${encodedWorkspaceId}/profile/build`}
                variant="contained"
              >
                Open Profile Build
              </Button>
              <Button
                LinkComponent={Link}
                endIcon={<ArrowForwardIcon />}
                href={`/workspaces/${encodedWorkspaceId}/profile/preview`}
                variant="outlined"
              >
                Open Profile Preview
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Stack>
    </AppShell>
  );
}
