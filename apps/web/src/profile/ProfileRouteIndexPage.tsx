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
import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";

interface ProfileRouteIndexPageProps {
  workspaceId: string;
}

// Renders compatibility links for the split Profile Build and Profile Preview routes.
export function ProfileRouteIndexPage({ workspaceId }: ProfileRouteIndexPageProps): ReactNode {
  const { t } = useTranslation("profile");
  const encodedWorkspaceId = encodeURIComponent(workspaceId);

  return (
    <AppShell activeRoute="profileBuild" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Typography component="h2" variant="h1">
          {t("routeIndex.title")}
        </Typography>

        <Card>
          <CardContent>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
              <Button
                LinkComponent={Link}
                endIcon={<ArrowForwardIcon />}
                href={`/workspaces/${encodedWorkspaceId}/profile/build`}
                variant="contained"
              >
                {t("routeIndex.openBuild")}
              </Button>
              <Button
                LinkComponent={Link}
                endIcon={<ArrowForwardIcon />}
                href={`/workspaces/${encodedWorkspaceId}/profile/preview`}
                variant="outlined"
              >
                {t("routeIndex.openPreview")}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Stack>
    </AppShell>
  );
}
