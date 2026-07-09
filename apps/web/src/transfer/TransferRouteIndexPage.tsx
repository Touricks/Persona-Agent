// Workspace Transfer index page that keeps bare /transfer links compatible (no formal index route,
// frontend decision #2 — mirrors ProfileRouteIndexPage).

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import { Button, Card, CardContent, Stack, Typography } from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";

interface TransferRouteIndexPageProps {
  workspaceId: string;
}

// Renders compatibility links for the split Transfer Export and Transfer Import routes.
export function TransferRouteIndexPage({ workspaceId }: TransferRouteIndexPageProps): ReactNode {
  const { t } = useTranslation("transfer");
  const encodedWorkspaceId = encodeURIComponent(workspaceId);

  return (
    <AppShell activeRoute="transferExport" workspaceId={workspaceId}>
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
                href={`/workspaces/${encodedWorkspaceId}/transfer/export`}
                variant="contained"
              >
                {t("routeIndex.openExport")}
              </Button>
              <Button
                LinkComponent={Link}
                endIcon={<ArrowForwardIcon />}
                href={`/workspaces/${encodedWorkspaceId}/transfer/import`}
                variant="outlined"
              >
                {t("routeIndex.openImport")}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Stack>
    </AppShell>
  );
}
