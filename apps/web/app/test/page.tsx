"use client";

import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from "@mui/material";
import { personaAuditResponseSchema, type PersonaAuditResponse } from "@persona-agent/contracts";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function TestAuditPage() {
  const [workspaceId, setWorkspaceId] = useState("ws_test");
  const [audit, setAudit] = useState<PersonaAuditResponse["data"] | null>(null);
  const [state, setState] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [errorMessage, setErrorMessage] = useState("");

  async function loadAudit() {
    setState("loading");
    setErrorMessage("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/audit`);
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error?.message ?? "Audit request failed.");
      }
      setAudit(personaAuditResponseSchema.parse(json).data);
      setState("ready");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Audit request failed.");
      setState("failed");
    }
  }

  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
            Test Audit
          </Typography>
          <Typography component="h1" variant="h4">
            V8 Audit
          </Typography>
        </Box>

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2}>
            <TextField label="Workspace" onChange={(event) => setWorkspaceId(event.target.value)} value={workspaceId} />
            <Button disabled={state === "loading"} onClick={loadAudit} variant="contained">
              Load Audit
            </Button>
            {state === "failed" ? <Alert severity="error">{errorMessage}</Alert> : null}
          </Stack>
        </Paper>

        {audit ? (
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <Stack spacing={2.5}>
              <Typography component="h2" variant="h6">
                Contract Surface
              </Typography>
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
                {audit.contractSurface.map((name) => (
                  <Chip key={name} label={name} />
                ))}
              </Stack>

              <Typography component="h2" variant="h6">
                Routes
              </Typography>
              <Table aria-label="Audit routes" size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Path</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {audit.routes.map((route) => (
                    <TableRow key={route}>
                      <TableCell>{route}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <Typography component="h2" variant="h6">
                Guardrails
              </Typography>
              <Stack spacing={1}>
                {audit.guardrails.map((guardrail) => (
                  <Alert key={guardrail} severity="info">
                    {guardrail}
                  </Alert>
                ))}
              </Stack>
            </Stack>
          </Paper>
        ) : null}
      </Stack>
    </Container>
  );
}
