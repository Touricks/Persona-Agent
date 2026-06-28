"use client";

import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import { BindingLensSummary } from "@persona-agent/ui";
import {
  analysisLensResponseSchema,
  correctionCanonicalMessageResponseSchema,
  personResponseSchema,
  speakerBindingResponseSchema
} from "@persona-agent/contracts";

import { useWorkspace, WorkspaceTextField } from "../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function BindingsPage() {
  const { validationError, workspaceId } = useWorkspace();
  const [displayName, setDisplayName] = useState("");
  const [sourceDocumentId, setSourceDocumentId] = useState("src_test");
  const [sourceSpeakerLabel, setSourceSpeakerLabel] = useState("");
  const [bindingAction, setBindingAction] = useState<"bind_existing" | "create_new" | "unknown" | "ignore">(
    "bind_existing"
  );
  const [personId, setPersonId] = useState("");
  const [lensName, setLensName] = useState("");
  const [lensId, setLensId] = useState("");
  const [bindingStatus, setBindingStatus] = useState("");
  const [correctionText, setCorrectionText] = useState("");
  const [correctionMessageId, setCorrectionMessageId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function createPerson() {
    setErrorMessage("");
    try {
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/people`, {
        displayName,
        aliases: sourceSpeakerLabel ? [sourceSpeakerLabel] : [],
        personType: "known_person"
      });
      const parsed = personResponseSchema.parse(response);
      setPersonId(parsed.data.person.id);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Person request failed.");
    }
  }

  async function createBinding() {
    setErrorMessage("");
    try {
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/speaker-bindings`, {
        sourceDocumentId,
        sourceSpeakerLabel,
        action: bindingAction,
        ...(bindingAction === "bind_existing" && personId ? { personId } : {}),
        ...(bindingAction === "create_new" ? { displayName } : {})
      });
      const parsed = speakerBindingResponseSchema.parse(response);
      setBindingStatus(parsed.data.binding.status);
      if (parsed.data.person) {
        setPersonId(parsed.data.person.id);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Binding request failed.");
    }
  }

  async function createLens() {
    setErrorMessage("");
    try {
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/analysis-lenses`, {
        name: lensName,
        purpose: "learn_person",
        perspectivePersonId: personId,
        targetPersonIds: personId ? [personId] : [],
        contextPersonIds: [],
        excludedPersonIds: []
      });
      const parsed = analysisLensResponseSchema.parse(response);
      setLensId(parsed.data.analysisLens.id);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Analysis lens request failed.");
    }
  }

  async function createCorrectionMessage() {
    setErrorMessage("");
    try {
      const response = await postJson(`/api/workspaces/${encodeURIComponent(workspaceId)}/corrections`, {
        correctionId: `correction-${Date.now()}`,
        speaker: "用户",
        text: correctionText,
        replyTo: []
      });
      const parsed = correctionCanonicalMessageResponseSchema.parse(response);
      setCorrectionMessageId(parsed.data.message.message_id);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Correction request failed.");
    }
  }

  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
            Identity
          </Typography>
          <Typography component="h1" variant="h4">
            Binding And Analysis Lens
          </Typography>
        </Box>

        {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <Stack spacing={2}>
              <Typography component="h2" variant="h6">
                Person
              </Typography>
              <WorkspaceTextField autoSave />
              <TextField label="Source speaker" onChange={(event) => setSourceSpeakerLabel(event.target.value)} value={sourceSpeakerLabel} />
              <TextField label="Display name" onChange={(event) => setDisplayName(event.target.value)} value={displayName} />
              <Button disabled={!displayName || Boolean(validationError)} onClick={createPerson} variant="contained">
                Create Person
              </Button>
              <TextField label="Person id" onChange={(event) => setPersonId(event.target.value)} value={personId} />
            </Stack>
          </Paper>

          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <Stack spacing={2}>
              <Typography component="h2" variant="h6">
                Speaker Binding
              </Typography>
              <TextField
                label="Source document"
                onChange={(event) => setSourceDocumentId(event.target.value)}
                value={sourceDocumentId}
              />
              <FormControl>
                <InputLabel id="binding-action-label">Action</InputLabel>
                <Select
                  label="Action"
                  labelId="binding-action-label"
                  onChange={(event) =>
                    setBindingAction(event.target.value as "bind_existing" | "create_new" | "unknown" | "ignore")
                  }
                  value={bindingAction}
                >
                  <MenuItem value="bind_existing">Bind existing</MenuItem>
                  <MenuItem value="create_new">Create new</MenuItem>
                  <MenuItem value="unknown">Unknown</MenuItem>
                  <MenuItem value="ignore">Ignore</MenuItem>
                </Select>
              </FormControl>
              <Button disabled={!sourceSpeakerLabel || Boolean(validationError)} onClick={createBinding} variant="contained">
                Confirm Binding
              </Button>
            </Stack>
          </Paper>

          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <Stack spacing={2}>
              <Typography component="h2" variant="h6">
                Analysis Lens
              </Typography>
              <TextField label="Lens name" onChange={(event) => setLensName(event.target.value)} value={lensName} />
              <Button disabled={!lensName || !personId || Boolean(validationError)} onClick={createLens} variant="contained">
                Create Lens
              </Button>
            </Stack>
          </Paper>

          <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
            <Stack spacing={2}>
              <Typography component="h2" variant="h6">
                Correction
              </Typography>
              <TextField
                label="Correction text"
                multiline
                onChange={(event) => setCorrectionText(event.target.value)}
                value={correctionText}
              />
              <Button disabled={!correctionText || Boolean(validationError)} onClick={createCorrectionMessage} variant="contained">
                Save Correction
              </Button>
            </Stack>
          </Paper>
        </Box>

        <BindingLensSummary
          analysisLensId={lensId}
          bindingStatus={bindingStatus}
          correctionMessageId={correctionMessageId}
          personId={personId}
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
