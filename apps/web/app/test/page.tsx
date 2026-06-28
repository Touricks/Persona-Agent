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
  Typography
} from "@mui/material";
import {
  personaAuditResponseSchema,
  providerTraceListResponseSchema,
  type PersonaAuditResponse,
  type ProviderTraceAuditSummary
} from "@persona-agent/contracts";

import { useWorkspace, WorkspaceTextField } from "../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function TestAuditPage() {
  const { validationError, workspaceId } = useWorkspace();
  const [audit, setAudit] = useState<PersonaAuditResponse["data"] | null>(null);
  const [providerTraces, setProviderTraces] = useState<ProviderTraceAuditSummary[]>([]);
  const [state, setState] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [errorMessage, setErrorMessage] = useState("");

  async function loadAudit() {
    setState("loading");
    setErrorMessage("");
    try {
      const workspace = encodeURIComponent(workspaceId);
      const [auditResponse, providerTraceResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/workspaces/${workspace}/audit`),
        fetch(`${apiBaseUrl}/api/workspaces/${workspace}/provider-traces`)
      ]);
      const auditJson = await auditResponse.json();
      const providerTraceJson = await providerTraceResponse.json();
      if (!auditResponse.ok) {
        throw new Error(auditJson?.error?.message ?? "Audit request failed.");
      }
      if (!providerTraceResponse.ok) {
        throw new Error(providerTraceJson?.error?.message ?? "Provider trace request failed.");
      }
      setAudit(personaAuditResponseSchema.parse(auditJson).data);
      setProviderTraces(providerTraceListResponseSchema.parse(providerTraceJson).data.providerTraces);
      setState("ready");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Audit request failed.");
      setProviderTraces([]);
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
            <WorkspaceTextField autoSave />
            <Button disabled={state === "loading" || Boolean(validationError)} onClick={loadAudit} variant="contained">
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

              <Typography component="h2" variant="h6">
                Provider Traces
              </Typography>
              <Table aria-label="Provider trace audit" size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Request</TableCell>
                    <TableCell>Model</TableCell>
                    <TableCell>Domain</TableCell>
                    <TableCell>Parse</TableCell>
                    <TableCell>Raw Audit</TableCell>
                    <TableCell>Retry</TableCell>
                    <TableCell>Reason</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {providerTraces.length > 0 ? (
                    providerTraces.map((trace) => (
                      <TableRow key={trace.id}>
                        <TableCell>{trace.requestId}</TableCell>
                        <TableCell>{trace.model}</TableCell>
                        <TableCell>{trace.domain}</TableCell>
                        <TableCell>{trace.parseStatus}</TableCell>
                        <TableCell>{trace.rawOutputAuditStatus}</TableCell>
                        <TableCell>{trace.retryCount}</TableCell>
                        <TableCell>{trace.redactedError?.message ?? "none"}</TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7}>No provider traces recorded for this workspace.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </Stack>
          </Paper>
        ) : null}
      </Stack>
    </Container>
  );
}
