"use client";

import { Box, Button, Chip, Paper, Stack, TextField, Typography } from "@mui/material";

import { useWorkspace } from "./workspace-context";

const quickLinks = [
  { href: "/import", label: "Import" },
  { href: "/bindings", label: "Bindings" },
  { href: "/test", label: "Audit" },
  { href: "/test/evidence", label: "Evidence" },
  { href: "/persona/person_test", label: "Persona" },
  { href: "/persona/person_test/answer", label: "Answer" }
];

export function WorkspaceSelector() {
  const workspace = useWorkspace();
  return (
    <Paper sx={{ borderRadius: 1, p: { xs: 2.5, md: 3 } }} variant="outlined">
      <Stack spacing={2.5}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
          <Box>
            <Typography component="h2" variant="h6">
              Workspace
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5 }} variant="body2">
              Select the product workspace id used by local Persona Agent pages.
            </Typography>
          </Box>
          <Chip color="primary" label={workspace.workspaceId} sx={{ alignSelf: { xs: "flex-start", md: "center" } }} />
        </Stack>

        <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "minmax(280px, 1fr) auto auto" } }}>
          <TextField
            error={Boolean(workspace.validationError)}
            helperText={workspace.validationError || "Use ws_ prefix, for example ws_manual-20260628."}
            label="Workspace"
            onChange={(event) => workspace.setDraftWorkspaceId(event.target.value)}
            required
            value={workspace.draftWorkspaceId}
          />
          <Button disabled={Boolean(workspace.validationError)} onClick={() => workspace.saveWorkspaceId()} variant="contained">
            Save
          </Button>
          <Button onClick={workspace.resetWorkspaceId} variant="outlined">
            Reset
          </Button>
        </Box>

        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
          {quickLinks.map((link) => (
            <Button href={link.href} key={link.href} size="small" variant="outlined">
              {link.label}
            </Button>
          ))}
        </Stack>
      </Stack>
    </Paper>
  );
}
