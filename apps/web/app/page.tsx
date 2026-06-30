// Workspace route for the PersonaMemory web shell.

"use client";

import AddIcon from "@mui/icons-material/Add";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import {
  Alert,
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
import { useState } from "react";
import type { ReactNode } from "react";
import { createWorkspaceResponseSchema, type WorkspaceRecord } from "@persona-memory/contracts";

import { AppShell } from "../src/shell/AppShell";
import { getWorkspaceShellReadModel } from "../src/shell/read-model";

type WorkspaceCreateState = "idle" | "creating" | "created" | "error";

// Renders the workspace overview route.
export default function WorkspacePage(): ReactNode {
  const readModel = getWorkspaceShellReadModel();
  const [createState, setCreateState] = useState<WorkspaceCreateState>("idle");
  const [createdWorkspace, setCreatedWorkspace] = useState<WorkspaceRecord | undefined>(undefined);
  const [createError, setCreateError] = useState<string | undefined>(undefined);

  // Creates a durable workspace through the Product API before source import.
  async function handleCreateWorkspace(): Promise<void> {
    setCreateState("creating");
    setCreateError(undefined);

    try {
      const response = await fetch("/api/workspaces", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          displayName: `Workspace ${new Date().toISOString()}`
        })
      });
      const body: unknown = await response.json();

      if (!response.ok) {
        throw new Error(errorMessageFromApiBody(body, response.status));
      }

      const parsed = createWorkspaceResponseSchema.parse(body);
      setCreatedWorkspace(parsed.workspace);
      setCreateState("created");
    } catch (error) {
      setCreateState("error");
      setCreateError(error instanceof Error ? error.message : "Workspace creation failed.");
    }
  }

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

        <Card>
          <CardContent>
            <Stack spacing={1.5}>
              <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
                <Typography component="h3" variant="h3">
                  Create workspace
                </Typography>
                <Chip color={createdWorkspace === undefined ? "default" : "success"} label={createState} size="small" />
              </Box>
              <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
                Create a durable workspace first, then import a conversation source into that workspace.
              </Typography>
              {createdWorkspace === undefined ? null : (
                <Alert severity="success">
                  Workspace created: {createdWorkspace.id}
                </Alert>
              )}
              {createState === "error" ? <Alert severity="error">{createError}</Alert> : null}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button
                  disabled={createState === "creating"}
                  onClick={() => {
                    void handleCreateWorkspace();
                  }}
                  startIcon={<AddIcon />}
                  sx={{ alignSelf: "flex-start" }}
                  variant="contained"
                >
                  {createState === "creating" ? "Creating" : "Create workspace"}
                </Button>
                {createdWorkspace === undefined ? null : (
                  <Button
                    LinkComponent={Link}
                    endIcon={<ArrowForwardIcon />}
                    href={`/import?workspaceId=${encodeURIComponent(createdWorkspace.id)}`}
                    sx={{ alignSelf: "flex-start" }}
                    variant="outlined"
                  >
                    Import source
                  </Button>
                )}
              </Stack>
            </Stack>
          </CardContent>
        </Card>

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

// Extracts a useful Product API message from an unknown error body.
function errorMessageFromApiBody(body: unknown, statusCode: number): string {
  if (typeof body === "object" && body !== null && "error" in body) {
    const envelope = body as { error?: { message?: unknown } };
    if (typeof envelope.error?.message === "string") {
      return envelope.error.message;
    }
  }

  return `Workspace API returned ${statusCode}.`;
}
