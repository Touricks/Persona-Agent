// Profile route for the PersonaMemory web shell.

"use client";

import {
  Card,
  CardContent,
  Chip,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import type { ReactNode } from "react";

import { AppShell } from "../../src/shell/AppShell";
import { getWorkspaceShellReadModel } from "../../src/shell/read-model";

// Renders read-only PersonaDocument domain shell state.
export default function ProfilePage(): ReactNode {
  const readModel = getWorkspaceShellReadModel();

  return (
    <AppShell activeHref="/profile">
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
