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

import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";

interface WorkspaceRequiredPageProps {
  surfaceName: string;
}

// Renders a root-level module blocker that sends users back to the Workbench.
export function WorkspaceRequiredPage({ surfaceName }: WorkspaceRequiredPageProps): ReactNode {
  const { t } = useTranslation("workspace");
  return (
    <AppShell activeRoute="workbench">
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Alert severity="info">
              <Stack spacing={0.5}>
                <Typography sx={{ fontWeight: 800 }}>{t("required.title")}</Typography>
                <Typography>{t("required.body", { surface: surfaceName })}</Typography>
              </Stack>
            </Alert>
            <Typography sx={{ color: "text.secondary", maxWidth: 720 }}>{t("required.hint")}</Typography>
            <Button LinkComponent={Link} href="/workbench" startIcon={<ArrowBackIcon />} sx={{ alignSelf: "flex-start" }} variant="contained">
              {t("common:nav.backToWorkbench")}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </AppShell>
  );
}
