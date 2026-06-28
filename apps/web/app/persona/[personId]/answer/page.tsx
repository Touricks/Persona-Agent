"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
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
import { PersonaAnswerPanel } from "@persona-agent/ui";
import {
  personaAnswerResponseSchema,
  type AnswerMode,
  type PersonaAnswer,
  type AnswerTrace
} from "@persona-agent/contracts";

import { useWorkspace, WorkspaceTextField } from "../../../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function PersonaAnswerPage() {
  const params = useParams<{ personId: string }>();
  const { validationError, workspaceId } = useWorkspace();
  const [question, setQuestion] = useState("");
  const [requestedMode, setRequestedMode] = useState<AnswerMode>("direct");
  const [selectedCommitId, setSelectedCommitId] = useState("");
  const [answer, setAnswer] = useState<PersonaAnswer | undefined>();
  const [trace, setTrace] = useState<AnswerTrace | undefined>();
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [errorMessage, setErrorMessage] = useState("");

  async function generateAnswer() {
    setStatus("loading");
    setErrorMessage("");
    setAnswer(undefined);
    setTrace(undefined);

    try {
      const response = await fetch(`${apiBaseUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/persona-answers`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          personId: params.personId,
          ...(selectedCommitId.trim() ? { personaCommitId: selectedCommitId.trim() } : {}),
          question,
          requestedMode,
          policyVersion: "answer-policy-v1"
        })
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error?.message ?? "Answer request failed.");
      }
      const parsed = personaAnswerResponseSchema.parse(json).data;
      setAnswer(parsed.answer);
      setTrace(parsed.trace);
      setStatus("ready");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Answer request failed.");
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
            Persona Answer
          </Typography>
        </Box>

        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" } }}>
              <WorkspaceTextField autoSave />
              <TextField label="Person" slotProps={{ input: { readOnly: true } }} value={params.personId} />
              <FormControl>
                <InputLabel id="persona-commit-label">Persona commit</InputLabel>
                <Select
                  label="Persona commit"
                  labelId="persona-commit-label"
                  onChange={(event) => setSelectedCommitId(event.target.value === "active" ? "" : event.target.value)}
                  value={selectedCommitId || "active"}
                >
                  <MenuItem value="active">Active head</MenuItem>
                  {selectedCommitId ? <MenuItem value={selectedCommitId}>{selectedCommitId}</MenuItem> : null}
                </Select>
              </FormControl>
            </Box>

            <TextField
              label="Persona commit id"
              onChange={(event) => setSelectedCommitId(event.target.value === "active" ? "" : event.target.value)}
              value={selectedCommitId}
            />
            <TextField label="Question" onChange={(event) => setQuestion(event.target.value)} value={question} />
            <FormControl>
              <InputLabel id="answer-mode-label">Answer mode</InputLabel>
              <Select
                label="Answer mode"
                labelId="answer-mode-label"
                onChange={(event) => setRequestedMode(event.target.value as AnswerMode)}
                value={requestedMode}
              >
                <MenuItem value="direct">Direct</MenuItem>
                <MenuItem value="applied">Applied</MenuItem>
                <MenuItem value="bounded">Bounded</MenuItem>
                <MenuItem value="no_answer">No answer</MenuItem>
              </Select>
            </FormControl>

            <Button
              disabled={status === "loading" || !question.trim() || Boolean(validationError)}
              onClick={generateAnswer}
              variant="contained"
            >
              Generate Answer
            </Button>
            {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}
          </Stack>
        </Paper>

        <PersonaAnswerPanel answer={answer} errorMessage={errorMessage} status={status} trace={trace} />
      </Stack>
    </Container>
  );
}
