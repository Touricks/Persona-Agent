// Trace Console route for the PersonaMemory web shell.

"use client";

import ManageSearchIcon from "@mui/icons-material/ManageSearch";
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

const traceSurfaces = [
  { label: "Imports", state: "Workspace scoped", countLabel: "0 loaded" },
  { label: "Profile Builds", state: "Run scoped", countLabel: "0 loaded" },
  { label: "Persona Chat", state: "Session scoped", countLabel: "0 loaded" },
  { label: "Queues", state: "Worker scoped", countLabel: "0 loaded" }
] as const;

// Renders the read-only Trace Console shell state.
export default function TracePage(): ReactNode {
  return (
    <AppShell activeHref="/trace">
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1 }}>
            <ManageSearchIcon color="primary" fontSize="small" />
            <Typography component="h2" variant="h1">
              Trace Console
            </Typography>
          </Box>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Workspace-specific trace routes read persisted import, profile build, chat, queue, worker, and issue state.
          </Typography>
        </Stack>

        <Grid container spacing={2}>
          {traceSurfaces.map((surface) => (
            <Grid key={surface.label} size={{ xs: 12, sm: 6, lg: 3 }}>
              <Card sx={{ height: "100%" }}>
                <CardContent>
                  <Stack spacing={1.4}>
                    <Typography component="h3" variant="h3">
                      {surface.label}
                    </Typography>
                    <Typography sx={{ color: "text.secondary" }}>{surface.state}</Typography>
                    <Chip label={surface.countLabel} size="small" sx={{ alignSelf: "flex-start" }} />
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
