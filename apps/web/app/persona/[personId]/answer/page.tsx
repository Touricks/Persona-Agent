"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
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
  workbenchReadinessResponseSchema,
  type AnswerTrace,
  type PersonaAnswer,
  type WorkbenchReadiness
} from "@persona-agent/contracts";

import { useWorkspace, WorkspaceTextField } from "../../../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function PersonaAnswerPage() {
  const params = useParams<{ personId: string }>();
  const { validationError, workspaceId } = useWorkspace();
  const [question, setQuestion] = useState("");
  const [selectedCommitId, setSelectedCommitId] = useState("");
  const [readiness, setReadiness] = useState<WorkbenchReadiness | undefined>();
  const [readinessStatus, setReadinessStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [answer, setAnswer] = useState<PersonaAnswer | undefined>();
  const [trace, setTrace] = useState<AnswerTrace | undefined>();
  const [status, setStatus] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [errorMessage, setErrorMessage] = useState("");

  const availableVersions = useMemo(() => readiness?.versions.filter((version) => version.hasPersonaDocument) ?? [], [readiness]);
  const selectedVersion = availableVersions.find((version) => version.personaCommitId === selectedCommitId);
  const blockingMessages = readiness?.blockers.map((blocker) => blocker.message) ?? [];
  const canSubmit =
    readinessStatus === "ready" &&
    !validationError &&
    !blockingMessages.length &&
    Boolean(selectedCommitId) &&
    Boolean(question.trim()) &&
    status !== "loading";

  useEffect(() => {
    let cancelled = false;

    async function loadReadiness() {
      setReadinessStatus("loading");
      setErrorMessage("");
      try {
        const response = await fetch(
          `${apiBaseUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/workbench/personas/${encodeURIComponent(params.personId)}/readiness`
        );
        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.error?.message ?? "Workbench readiness request failed.");
        }
        const parsed = workbenchReadinessResponseSchema.parse(json).data;
        if (cancelled) {
          return;
        }
        setReadiness(parsed);
        const defaultCommitId =
          parsed.answerDefaults.commitSelector.personaCommitId ??
          parsed.versions.find((version) => version.hasPersonaDocument)?.personaCommitId ??
          "";
        setSelectedCommitId(defaultCommitId);
        setReadinessStatus("ready");
      } catch (error) {
        if (cancelled) {
          return;
        }
        setReadiness(undefined);
        setSelectedCommitId("");
        setReadinessStatus("failed");
        setErrorMessage(error instanceof Error ? error.message : "Workbench readiness request failed.");
      }
    }

    void loadReadiness();
    return () => {
      cancelled = true;
    };
  }, [params.personId, workspaceId]);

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
          personaCommitId: selectedCommitId,
          question,
          policyVersion: readiness?.answerDefaults.policyVersion ?? "answer-policy-v1"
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
              <FormControl disabled={readinessStatus !== "ready" || !availableVersions.length}>
                <InputLabel id="persona-commit-label">Persona commit</InputLabel>
                <Select
                  label="Persona commit"
                  labelId="persona-commit-label"
                  onChange={(event) => setSelectedCommitId(event.target.value)}
                  value={selectedCommitId}
                >
                  {availableVersions.map((version) => (
                    <MenuItem key={version.personaCommitId} value={version.personaCommitId}>
                      {version.summaryLabel}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>

            {readinessStatus === "loading" ? (
              <Alert icon={<CircularProgress size={18} />} severity="info">
                Loading workbench readiness.
              </Alert>
            ) : null}

            {readinessStatus === "ready" && selectedVersion ? (
              <Alert severity="info">
                Using commit {selectedVersion.summaryLabel} from Version History. Response mode is decided by evidence policy.
              </Alert>
            ) : null}

            {blockingMessages.length ? (
              <Alert severity="warning">
                {blockingMessages.join(" ")}
              </Alert>
            ) : null}

            <TextField
              label="Question"
              minRows={2}
              multiline
              onChange={(event) => setQuestion(event.target.value)}
              value={question}
            />

            <Button disabled={!canSubmit} onClick={generateAnswer} variant="contained">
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
