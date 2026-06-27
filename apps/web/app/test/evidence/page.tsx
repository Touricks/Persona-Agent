"use client";

import { useState } from "react";
import { Alert, Box, Button, Container, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import { EvidenceAuditPanel } from "@persona-agent/ui";
import {
  evidenceWindowBuildResponseSchema,
  observationValidationResponseSchema,
  windowExtractionParseResponseSchema,
  type EvidenceRef,
  type EvidenceWindow,
  type ObservationRecord,
  type PersonaDomain
} from "@persona-agent/contracts";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function EvidenceAuditPage() {
  const [workspaceId, setWorkspaceId] = useState("ws_test");
  const [sourceDocumentId, setSourceDocumentId] = useState("src_test");
  const [personId, setPersonId] = useState("person_test");
  const [domain, setDomain] = useState<PersonaDomain>("core");
  const [patternKey, setPatternKey] = useState("core_motivation");
  const [timelineJson, setTimelineJson] = useState("");
  const [speakerBindingsJson, setSpeakerBindingsJson] = useState("");
  const [providerOutputJson, setProviderOutputJson] = useState("");
  const [candidateJson, setCandidateJson] = useState("");
  const [evidenceWindows, setEvidenceWindows] = useState<EvidenceWindow[]>([]);
  const [rawOutput, setRawOutput] = useState<unknown>(null);
  const [observationRecord, setObservationRecord] = useState<ObservationRecord | undefined>();
  const [evidenceRefs, setEvidenceRefs] = useState<EvidenceRef[]>([]);
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed" | "rejected">("empty");
  const [errorMessage, setErrorMessage] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");

  async function buildWindows() {
    await runAction(async () => {
      const response = await postJson(`/api/workspaces/${workspaceId}/evidence-windows/build`, {
        sourceDocumentId,
        timelineMessages: parseJson(timelineJson),
        speakerBindings: parseJson(speakerBindingsJson),
        policy: {
          version: "window_policy_v1",
          maxMessages: 3,
          overlapMessages: 1,
          maxTimeGapMinutes: 30
        }
      });
      const parsed = evidenceWindowBuildResponseSchema.parse(response);
      setEvidenceWindows(parsed.data.evidenceWindows);
      setStatus("ready");
    });
  }

  async function parseOutput() {
    await runAction(async () => {
      const output = parseJson(providerOutputJson);
      const response = await postJson(`/api/workspaces/${workspaceId}/window-extractions`, {
        domain,
        output
      });
      const parsed = windowExtractionParseResponseSchema.parse(response);
      setRawOutput(parsed.data.parsedOutput);
      setStatus("ready");
    });
  }

  async function validateObservation() {
    await runAction(async () => {
      const firstWindow = evidenceWindows[0];
      if (!firstWindow) {
        throw new Error("Build an evidence window before validation.");
      }
      const response = await postJson(`/api/workspaces/${workspaceId}/observations/validate`, {
        sourceDocumentId,
        personId,
        evidenceWindow: firstWindow,
        timelineMessages: parseJson(timelineJson),
        candidate: parseJson(candidateJson),
        domain,
        patternKey: { domain, key: patternKey }
      });
      const parsed = observationValidationResponseSchema.parse(response);
      setObservationRecord(parsed.data.observationRecord);
      setEvidenceRefs(parsed.data.evidenceRefs);
      setRejectionReason(parsed.data.rejected?.reason ?? "");
      setStatus(parsed.data.rejected ? "rejected" : "ready");
    });
  }

  async function runAction(action: () => Promise<void>) {
    setStatus("loading");
    setErrorMessage("");
    setRejectionReason("");
    try {
      await action();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Evidence audit request failed.");
      setStatus("failed");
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
            Evidence Audit
          </Typography>
        </Box>

        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(5, 1fr)" } }}>
              <TextField label="Workspace" onChange={(event) => setWorkspaceId(event.target.value)} value={workspaceId} />
              <TextField
                label="Source document"
                onChange={(event) => setSourceDocumentId(event.target.value)}
                value={sourceDocumentId}
              />
              <TextField label="Person" onChange={(event) => setPersonId(event.target.value)} value={personId} />
              <TextField label="Domain" onChange={(event) => setDomain(event.target.value as PersonaDomain)} select value={domain}>
                <MenuItem value="core">Core</MenuItem>
                <MenuItem value="dialogue">Dialogue</MenuItem>
                <MenuItem value="decision">Decision</MenuItem>
                <MenuItem value="relationship">Relationship</MenuItem>
                <MenuItem value="topic">Topic</MenuItem>
              </TextField>
              <TextField label="Pattern key" onChange={(event) => setPatternKey(event.target.value)} value={patternKey} />
            </Box>

            <TextField label="Timeline messages JSON" minRows={6} multiline onChange={(event) => setTimelineJson(event.target.value)} value={timelineJson} />
            <TextField label="Speaker bindings JSON" minRows={4} multiline onChange={(event) => setSpeakerBindingsJson(event.target.value)} value={speakerBindingsJson} />
            <TextField label="Provider output JSON" minRows={4} multiline onChange={(event) => setProviderOutputJson(event.target.value)} value={providerOutputJson} />
            <TextField label="Candidate observation JSON" minRows={4} multiline onChange={(event) => setCandidateJson(event.target.value)} value={candidateJson} />

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <Button disabled={status === "loading"} onClick={buildWindows} variant="contained">
                Build Windows
              </Button>
              <Button disabled={status === "loading"} onClick={parseOutput} variant="outlined">
                Parse Output
              </Button>
              <Button disabled={status === "loading" || evidenceWindows.length === 0} onClick={validateObservation} variant="contained">
                Validate Observation
              </Button>
            </Stack>
          </Stack>
        </Paper>

        <EvidenceAuditPanel
          errorMessage={errorMessage}
          evidenceRefs={evidenceRefs}
          evidenceWindows={evidenceWindows}
          rawOutput={rawOutput}
          rejectionReason={rejectionReason}
          status={status}
          {...(observationRecord ? { observationRecord } : {})}
        />
      </Stack>
    </Container>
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

function parseJson(value: string): unknown {
  return JSON.parse(value);
}
