"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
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
import { PersonaProfilePanel } from "@persona-agent/ui";
import {
  personaDocumentBuildResponseSchema,
  workbenchEvidenceTraceResponseSchema,
  workbenchReadinessResponseSchema,
  type PersonaDocument,
  type WorkbenchReadiness
} from "@persona-agent/contracts";

import { PersonaCorrections } from "./corrections";
import { PersonaEvidenceDrawer, type PersonaEvidenceTrace } from "./evidence-drawer";
import { useWorkspace, WorkspaceTextField } from "../../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function PersonaPage() {
  const params = useParams<{ personId: string }>();
  const personId = params.personId;
  const { validationError, workspaceId } = useWorkspace();
  const [readiness, setReadiness] = useState<WorkbenchReadiness | undefined>();
  const [personaDocument, setPersonaDocument] = useState<PersonaDocument | undefined>();
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [evidenceTrace, setEvidenceTrace] = useState<PersonaEvidenceTrace | undefined>();

  const activeVersion = useMemo(() => readiness?.versions.find((version) => version.isActiveHead), [readiness]);
  const blockingMessages = readiness?.blockers.map((blocker) => blocker.message) ?? [];

  useEffect(() => {
    void refreshWorkbench();
  }, [personId, workspaceId]);

  async function refreshWorkbench() {
    setStatus("loading");
    setErrorMessage("");
    setEvidenceTrace(undefined);
    try {
      const nextReadiness = await fetchReadiness();
      setReadiness(nextReadiness);
      if (nextReadiness.activeDocument.available && nextReadiness.activeDocument.personaCommitId) {
        await loadPersonaDocument(nextReadiness.activeDocument.personaCommitId);
      } else {
        setPersonaDocument(undefined);
        setStatus(nextReadiness.blockers.length ? "empty" : "ready");
      }
    } catch (error) {
      setReadiness(undefined);
      setPersonaDocument(undefined);
      setStatus("failed");
      setErrorMessage(error instanceof Error ? error.message : "Persona workbench request failed.");
    }
  }

  async function fetchReadiness() {
    const response = await fetch(
      `${apiBaseUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/workbench/personas/${encodeURIComponent(personId)}/readiness`
    );
    const json = await response.json();
    if (!response.ok) {
      throw new Error(json?.error?.message ?? "Workbench readiness request failed.");
    }
    return workbenchReadinessResponseSchema.parse(json).data;
  }

  async function loadPersonaDocument(personaCommitId: string) {
    const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/persona-documents/build`, {
      personId,
      personaCommitId,
      generatedAt: new Date().toISOString()
    });
    const document = personaDocumentBuildResponseSchema.parse(response).data.personaDocument;
    setPersonaDocument(document);
    setStatus("ready");
  }

  async function refreshEvidenceTrace() {
    setErrorMessage("");
    try {
      const commitQuery = personaDocument?.personaCommitId ? `?personaCommitId=${encodeURIComponent(personaDocument.personaCommitId)}` : "";
      const response = await fetch(
        `${apiBaseUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/workbench/personas/${encodeURIComponent(personId)}/evidence-trace${commitQuery}`
      );
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error?.message ?? "Evidence trace request failed.");
      }
      const trace = workbenchEvidenceTraceResponseSchema.parse(json).data;
      setEvidenceTrace(trace);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Evidence trace request failed.");
      setStatus("failed");
    }
  }

  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
            Persona
          </Typography>
          <Typography component="h1" variant="h4">
            Persona Profile
          </Typography>
        </Box>

        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" } }}>
              <WorkspaceTextField autoSave />
              <TextField label="Person" slotProps={{ input: { readOnly: true } }} value={personId} />
              <TextField
                label="Active commit"
                slotProps={{ input: { readOnly: true } }}
                value={activeVersion?.summaryLabel ?? "not available"}
              />
            </Box>

            {status === "loading" ? (
              <Alert icon={<CircularProgress size={18} />} severity="info">
                Loading workbench readiness.
              </Alert>
            ) : null}

            {blockingMessages.length ? <Alert severity="warning">{blockingMessages.join(" ")}</Alert> : null}

            <WorkbenchReadinessPanel readiness={readiness} />

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <Button disabled={status === "loading"} onClick={refreshWorkbench} variant="contained">
                Refresh Workbench
              </Button>
              <Button
                disabled={status === "loading" || !readiness?.activeDocument.personaCommitId || Boolean(validationError)}
                onClick={() => readiness?.activeDocument.personaCommitId && loadPersonaDocument(readiness.activeDocument.personaCommitId)}
                variant="outlined"
              >
                Load Active Document
              </Button>
              <Button disabled={!personaDocument || status === "loading"} onClick={refreshEvidenceTrace} variant="outlined">
                Refresh Evidence Trace
              </Button>
              <Button disabled={!personaDocument} onClick={() => setEvidenceOpen(true)} variant="outlined">
                Open Evidence
              </Button>
            </Stack>
          </Stack>
        </Paper>

        <PersonaProfilePanel
          commits={[]}
          errorMessage={errorMessage}
          personaDocument={personaDocument}
          status={status}
        />

        <PersonaCorrections apiBaseUrl={apiBaseUrl} disabled={Boolean(validationError)} workspaceId={workspaceId} />
        <PersonaEvidenceDrawer
          evidenceTrace={evidenceTrace}
          onClose={() => setEvidenceOpen(false)}
          open={evidenceOpen}
          personaDocument={personaDocument}
        />
      </Stack>
    </Container>
  );
}

function WorkbenchReadinessPanel(props: { readiness: WorkbenchReadiness | undefined }) {
  if (!props.readiness) {
    return <Alert severity="info">Workbench readiness is not loaded.</Alert>;
  }

  return (
    <Stack spacing={2}>
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(4, 1fr)" } }}>
        <Metric label="Sources" value={String(props.readiness.sourceDocuments.length)} />
        <Metric label="Versions" value={String(props.readiness.versions.length)} />
        <Metric label="Evidence links" value={String(props.readiness.evidencePipeline.evidenceRefCount)} />
        <Metric label="Editable fields" value={props.readiness.editableFields.join(", ")} />
      </Box>

      <Table aria-label="Workbench version history" size="small">
        <TableHead>
          <TableRow>
            <TableCell>Version</TableCell>
            <TableCell>Commit</TableCell>
            <TableCell>Document</TableCell>
            <TableCell>Sources</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {props.readiness.versions.map((version) => (
            <TableRow key={version.personaCommitId}>
              <TableCell>{version.summaryLabel}</TableCell>
              <TableCell>{version.personaCommitId}</TableCell>
              <TableCell>{version.hasPersonaDocument ? "available" : "missing"}</TableCell>
              <TableCell>{version.sourceDocumentIds.join(", ") || "none"}</TableCell>
            </TableRow>
          ))}
          {!props.readiness.versions.length ? (
            <TableRow>
              <TableCell colSpan={4}>No repository-backed versions are available.</TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
    </Stack>
  );
}

function Metric(props: { label: string; value: string }) {
  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1.5 }}>
      <Typography color="text.secondary" variant="caption">
        {props.label}
      </Typography>
      <Typography sx={{ overflowWrap: "anywhere" }} variant="body2">
        {props.value}
      </Typography>
    </Box>
  );
}

async function postJson(path: string, body: unknown) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const json = await response.json();
  if (!response.ok) {
    throw new Error(json?.error?.message ?? "Request failed.");
  }
  return json;
}
