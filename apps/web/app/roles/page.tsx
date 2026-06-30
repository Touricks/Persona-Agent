// Role registry route for the PersonaMemory web shell.

"use client";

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

import { AppShell } from "../../src/shell/AppShell";
import { getWorkspaceShellReadModel } from "../../src/shell/read-model";

// Renders read-only role class shell state.
export default function RolesPage(): ReactNode {
  const readModel = getWorkspaceShellReadModel();

  return (
    <AppShell activeHref="/roles">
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
