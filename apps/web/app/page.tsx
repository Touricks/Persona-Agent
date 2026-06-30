// Workspace route for the PersonaMemory web shell.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";

import { AppShell } from "../src/shell/AppShell";
import { getWorkspaceShellReadModel } from "../src/shell/read-model";

// Renders the workspace overview route.
export default function WorkspacePage(): ReactNode {
  const readModel = getWorkspaceShellReadModel();

  return (
    <AppShell activeHref="/">
      <Stack spacing={3}>
        <Box>
          <Typography component="h2" variant="h1">
            Workspace Control
          </Typography>
          <Typography sx={{ color: "text.secondary", mt: 0.75, maxWidth: 760 }}>
            Durable workspace state will enter through source import, role binding, profile versioning, and
            trace read models.
          </Typography>
        </Box>

        <Grid container spacing={2}>
          {readModel.routes.slice(1).map((route) => (
            <Grid key={route.href} size={{ xs: 12, sm: 6, lg: 3 }}>
              <Card sx={{ height: "100%" }}>
                <CardContent>
                  <Stack spacing={2} sx={{ height: "100%" }}>
                    <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
                      <Typography component="h3" variant="h3">
                        {route.label}
                      </Typography>
                      <Chip label={route.status} size="small" />
                    </Box>
                    <Typography sx={{ color: "text.secondary", minHeight: 48 }}>{route.description}</Typography>
                    <Button
                      LinkComponent={Link}
                      href={route.href}
                      endIcon={<ArrowForwardIcon />}
                      sx={{ alignSelf: "flex-start", mt: "auto" }}
                      variant="outlined"
                    >
                      Open
                    </Button>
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
