"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Alert, Box, Button, Container, Paper, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import { PersonaProfilePanel } from "@persona-agent/ui";
import {
  personaCommitBuildResponseSchema,
  personaDocumentBuildResponseSchema,
  personaRestoreResponseSchema,
  type PersonaCommitBuildResponse,
  type PersonaDocument
} from "@persona-agent/contracts";

import { PersonaCorrections } from "./corrections";
import { PersonaEvidenceDrawer, type PersonaEvidenceTrace } from "./evidence-drawer";
import { PersonaVersions } from "./versions";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

type CommitBuildData = PersonaCommitBuildResponse["data"];

export default function PersonaPage() {
  const params = useParams<{ personId: string }>();
  const personId = params.personId;
  const [workspaceId, setWorkspaceId] = useState("ws_test");
  const [commitJson, setCommitJson] = useState("");
  const [commitBuilds, setCommitBuilds] = useState<CommitBuildData[]>([]);
  const [personaDocument, setPersonaDocument] = useState<PersonaDocument | undefined>();
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [errorMessage, setErrorMessage] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [restoreMessage, setRestoreMessage] = useState("");
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [evidenceTraceJson, setEvidenceTraceJson] = useState("");
  const [evidenceTrace, setEvidenceTrace] = useState<PersonaEvidenceTrace | undefined>();
  const [activeSection, setActiveSection] = useState(0);

  const commits = useMemo(() => commitBuilds.map((build) => build.commit), [commitBuilds]);
  const latestBuild = commitBuilds.at(-1);

  async function buildCommit() {
    await runAction(async () => {
      const parsedRequest = parseObject(commitJson);
      const latest = commitBuilds.at(-1);
      const requestBody =
        latest && !("parentCommit" in parsedRequest)
          ? {
              ...parsedRequest,
              parentCommit: {
                id: latest.commit.id,
                commitNumber: latest.commit.commitNumber
              },
              currentHead: latest.head
            }
          : parsedRequest;

      const response = await postJson(`/api/workspaces/${workspaceId}/persona-commits/build`, requestBody);
      const parsed = personaCommitBuildResponseSchema.parse(response).data;
      setCommitBuilds((current) => [...current, parsed]);
      setCommitMessage(`commit ${parsed.commit.id}`);
      setRestoreMessage("");
      await buildPersonaDocumentFrom(parsed);
    });
  }

  async function buildPersonaDocument() {
    await runAction(async () => {
      if (!latestBuild) {
        throw new Error("Build a commit before building a persona document.");
      }
      await buildPersonaDocumentFrom(latestBuild);
    });
  }

  async function restoreFirstVersion() {
    await runAction(async () => {
      const first = commitBuilds[0];
      const latest = commitBuilds.at(-1);
      if (!first || !latest || commitBuilds.length < 2) {
        throw new Error("At least two commits are required before restore.");
      }

      const response = await postJson(`/api/workspaces/${workspaceId}/persona-commits/restore`, {
        currentCommit: latest.commit,
        currentHead: latest.head,
        targetCommit: first.commit,
        targetSnapshots: first.snapshots,
        restoredAt: new Date().toISOString()
      });
      const restored = personaRestoreResponseSchema.parse(response).data;
      setCommitBuilds((current) => [...current, restored]);
      setRestoreMessage(`restore ${restored.commit.id}`);
      await buildPersonaDocumentFrom(restored);
    });
  }

  async function loadEvidenceTrace() {
    await runAction(async () => {
      setEvidenceTrace(parseObject(evidenceTraceJson) as unknown as PersonaEvidenceTrace);
    });
  }

  async function buildPersonaDocumentFrom(build: CommitBuildData) {
    const snapshot = build.snapshots.find((candidate) => candidate.personId === personId) ?? build.snapshots[0];
    if (!snapshot) {
      throw new Error(`Commit ${build.commit.id} has no snapshot for ${personId}.`);
    }
    const response = await postJson(`/api/workspaces/${workspaceId}/persona-documents/build`, {
      commit: build.commit,
      snapshot,
      generatedAt: new Date().toISOString()
    });
    const document = personaDocumentBuildResponseSchema.parse(response).data.personaDocument;
    setPersonaDocument(document);
  }

  async function runAction(action: () => Promise<void>) {
    setStatus("loading");
    setErrorMessage("");
    try {
      await action();
      setStatus("ready");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Persona request failed.");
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

        {commitMessage ? <Alert severity="success">{commitMessage}</Alert> : null}
        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

        <Tabs
          aria-label="Persona profile sections"
          onChange={(_event, value) => setActiveSection(value)}
          value={activeSection}
        >
          <Tab label="Build" />
          <Tab label="Document" />
          <Tab label="Versions" />
        </Tabs>

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
              <TextField label="Workspace" onChange={(event) => setWorkspaceId(event.target.value)} value={workspaceId} />
              <TextField label="Person" slotProps={{ input: { readOnly: true } }} value={personId} />
            </Box>
            <TextField
              label="Commit request JSON"
              minRows={14}
              multiline
              onChange={(event) => setCommitJson(event.target.value)}
              value={commitJson}
            />
            <TextField
              label="Evidence trace JSON"
              minRows={8}
              multiline
              onChange={(event) => setEvidenceTraceJson(event.target.value)}
              value={evidenceTraceJson}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <Button disabled={status === "loading" || !commitJson.trim()} onClick={buildCommit} variant="contained">
                Build Commit
              </Button>
              <Button disabled={status === "loading" || !latestBuild} onClick={buildPersonaDocument} variant="outlined">
                Build Persona Document
              </Button>
              <Button disabled={status === "loading" || !evidenceTraceJson.trim()} onClick={loadEvidenceTrace} variant="outlined">
                Load Evidence Trace
              </Button>
              <Button disabled={!personaDocument} onClick={() => setEvidenceOpen(true)} variant="outlined">
                Open Evidence
              </Button>
            </Stack>
          </Stack>
        </Paper>

        <PersonaProfilePanel
          commits={commits}
          errorMessage={errorMessage}
          personaDocument={personaDocument}
          status={status}
        />

        <PersonaVersions
          commits={commits}
          onRestoreFirstVersion={restoreFirstVersion}
          restoreDisabled={status === "loading"}
          restoreMessage={restoreMessage}
        />

        <PersonaCorrections apiBaseUrl={apiBaseUrl} workspaceId={workspaceId} />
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

function parseObject(value: string): Record<string, unknown> {
  const parsed = JSON.parse(value);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Commit request JSON must be an object.");
  }
  return parsed as Record<string, unknown>;
}
