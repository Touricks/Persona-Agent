// Client-rendered import workflow for Feishu text and canonical JSONL sources.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useState } from "react";

import { AppShell } from "../shell/AppShell";
import {
  createInitialImportFormState,
  inferSourceFormatFromFilename,
  sourceFormatOptions,
  submitConversationImport,
  type ImportFormState,
  type ImportSubmissionResult
} from "./import-client";

type ImportRequestState = "idle" | "submitting";

interface ImportConversationPageProps {
  workspaceId: string;
}

// Renders the Import page workflow.
export function ImportConversationPage({ workspaceId }: ImportConversationPageProps): ReactNode {
  const [form, setForm] = useState<ImportFormState>(() => createInitialImportFormState());
  const [requestState, setRequestState] = useState<ImportRequestState>("idle");
  const [result, setResult] = useState<ImportSubmissionResult | undefined>(undefined);
  const selectedFormat = sourceFormatOptions.find((option) => option.value === form.sourceFormat) ?? sourceFormatOptions[0];

  // Updates the selected parser format.
  function handleSourceFormatChange(nextValue: string | null): void {
    if (nextValue === null) {
      return;
    }

    setForm((current) => ({
      ...current,
      sourceFormat: nextValue === "canonical_jsonl" ? "canonical_jsonl" : "feishu_text"
    }));
  }

  // Updates the stored filename for paste and upload imports.
  function handleFilenameChange(event: ChangeEvent<HTMLInputElement>): void {
    setForm((current) => ({ ...current, filename: event.target.value }));
  }

  // Updates the raw source text used by the import request.
  function handleRawTextChange(event: ChangeEvent<HTMLInputElement>): void {
    setForm((current) => ({ ...current, rawText: event.target.value }));
  }

  // Reads an uploaded text or JSONL file into the import form.
  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (file === undefined) {
      return;
    }

    const text = await file.text();
    setForm((current) => ({
      ...current,
      filename: file.name,
      rawText: text,
      sourceFormat: inferSourceFormatFromFilename(file.name)
    }));
    setResult(undefined);
    event.target.value = "";
  }

  // Submits the import request and stores the latest result state.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setRequestState("submitting");
    const submissionResult = await submitConversationImport(workspaceId, form);
    setResult(submissionResult);
    setRequestState("idle");
  }

  return (
    <AppShell activeRoute="import" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1 }}>
            <UploadFileIcon color="primary" fontSize="small" />
            <Typography component="h2" variant="h1">
              Import Conversation
            </Typography>
          </Box>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Add Feishu transcript text or canonical JSONL as a durable source, then bind speakers from the generated read model.
          </Typography>
        </Stack>

        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, lg: 7 }}>
            <Card data-testid="import-source-intake">
              <CardContent>
                <Box component="form" onSubmit={handleSubmit}>
                  <Stack spacing={2.25}>
                    <Stack spacing={1.5}>
                      <Typography component="h3" variant="h3">
                        Source Intake
                      </Typography>
                      <Typography sx={{ color: "text.secondary" }}>
                        Raw transcript text is accepted only here as the source input. Parsed source state is persisted by the Product API.
                      </Typography>
                      <Stack spacing={1}>
                        <Typography component="p" sx={{ fontWeight: 800 }}>
                          Parser contract
                        </Typography>
                        <ToggleButtonGroup
                          aria-label="Source parser format"
                          color="primary"
                          exclusive
                          fullWidth
                          onChange={(_event, nextValue: string | null) => handleSourceFormatChange(nextValue)}
                          size="small"
                          value={form.sourceFormat}
                        >
                          {sourceFormatOptions.map((option) => (
                            <ToggleButton aria-label={option.label} key={option.value} value={option.value}>
                              {option.label}
                            </ToggleButton>
                          ))}
                        </ToggleButtonGroup>
                        <Typography sx={{ color: "text.secondary" }}>{selectedFormat?.helperText}</Typography>
                      </Stack>
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 12, sm: 7 }}>
                          <TextField fullWidth label="Filename" onChange={handleFilenameChange} size="small" value={form.filename} />
                        </Grid>
                      </Grid>
                      <Stack
                        data-testid="import-action-row"
                        direction={{ xs: "column", sm: "row" }}
                        spacing={1.25}
                        sx={{ alignItems: { xs: "stretch", sm: "center" } }}
                      >
                        <Button component="label" startIcon={<UploadFileIcon />} sx={{ width: { xs: "100%", sm: "auto" } }} variant="outlined">
                          Upload file
                          <Box
                            component="input"
                            hidden
                            accept={selectedFormat?.accept}
                            onChange={(event: ChangeEvent<HTMLInputElement>) => {
                              void handleFileChange(event);
                            }}
                            type="file"
                          />
                        </Button>
                        <Button
                          disabled={requestState === "submitting"}
                          endIcon={<ArrowForwardIcon />}
                          sx={{ width: { xs: "100%", sm: "auto" } }}
                          type="submit"
                          variant="contained"
                        >
                          {requestState === "submitting" ? "Importing" : "Import source"}
                        </Button>
                      </Stack>
                      <TextField
                        fullWidth
                        label="Paste transcript text"
                        minRows={10}
                        multiline
                        onChange={handleRawTextChange}
                        value={form.rawText}
                      />
                    </Stack>
                  </Stack>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, lg: 5 }}>
            <ImportResultPanel result={result} />
          </Grid>
        </Grid>
      </Stack>
    </AppShell>
  );
}

interface ImportResultPanelProps {
  result: ImportSubmissionResult | undefined;
}

// Renders success, error, and empty import result states.
export function ImportResultPanel({ result }: ImportResultPanelProps): ReactNode {
  if (result === undefined) {
    return (
      <Card data-testid="import-result-panel">
        <CardContent>
          <Stack spacing={1.2}>
            <Typography component="h3" variant="h3">
              Result & next steps
            </Typography>
            <Typography sx={{ color: "text.secondary" }}>No source imported in this browser session.</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (result.status === "error") {
    return <ImportErrorPanel result={result} />;
  }

  const sourceDocument = result.importResponse.sourceDocument;
  const importQuality = result.importResponse.importQuality.report;
  const speakerLabel =
    result.importResponse.speakerCount > 0
      ? `${result.importResponse.speakerCount} speakers detected`
      : "speaker detection unavailable";
  const qualityWarnings = importQuality.warnings;

  return (
    <Card data-testid="import-result-panel">
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h3" variant="h3">
              Import complete
            </Typography>
            <Chip color={sourceDocument.parseStatus === "warning" ? "warning" : "success"} label={sourceDocument.parseStatus} size="small" />
          </Box>
          <ResultRow label="Filename" value={sourceDocument.filename ?? "filename unavailable"} />
          <ResultRow label="Source status" value={sourceDocument.lifecycleStatus} />
          <ResultRow label="Parse status" value={sourceDocument.parseStatus} />
          <ResultRow label="Messages" value={`${result.importResponse.canonicalMessageCount} canonical messages`} />
          <ResultRow label="Speakers" value={speakerLabel} />
          <ResultRow label="Quality" value={`${importQuality.status}, ${qualityWarnings.length} warnings`} />
          {qualityWarnings.length === 0 ? null : (
            <Alert severity="warning">
              <Typography component="p" sx={{ fontWeight: 800 }}>
                Quality warnings
              </Typography>
              <Box component="ul" sx={{ mb: 0, mt: 0.75, pl: 2.5 }}>
                {qualityWarnings.map((warning) => (
                  <Typography component="li" key={warning}>
                    {warning}
                  </Typography>
                ))}
              </Box>
            </Alert>
          )}
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button
              LinkComponent={Link}
              href={`/workspaces/${encodeURIComponent(result.workspaceId)}/roles?sourceDocumentId=${encodeURIComponent(sourceDocument.id)}`}
              size="small"
              variant="contained"
            >
              Go to Roles
            </Button>
            <Button
              LinkComponent={Link}
              href={`/workspaces/${encodeURIComponent(result.workspaceId)}/trace`}
              size="small"
              variant="outlined"
            >
              Open Trace
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface ImportErrorPanelProps {
  result: Extract<ImportSubmissionResult, { status: "error" }>;
}

// Renders API dependency, validation, and import failure states.
function ImportErrorPanel({ result }: ImportErrorPanelProps): ReactNode {
  const title = result.errorCode === "API_DEPENDENCY_MISSING" ? "API dependency missing" : "Import failed";

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.4}>
          <Alert severity={result.errorCode === "CLIENT_VALIDATION_ERROR" ? "warning" : "error"}>
            <Typography component="p" sx={{ fontWeight: 800 }}>
              {title}
            </Typography>
            <Typography component="p">{result.message}</Typography>
          </Alert>
          <ResultRow label="code" value={result.errorCode} />
          {result.statusCode !== undefined ? <ResultRow label="status" value={String(result.statusCode)} /> : null}
          {result.issues?.map((issue) => <ResultRow key={`${issue.path}:${issue.message}`} label={issue.path} value={issue.message} />)}
        </Stack>
      </CardContent>
    </Card>
  );
}

interface ResultRowProps {
  label: string;
  value: string;
}

// Renders a compact label/value row for import result metadata.
function ResultRow({ label, value }: ResultRowProps): ReactNode {
  return (
    <Box
      sx={{
        display: "grid",
        gap: 1,
        gridTemplateColumns: { xs: "1fr", sm: "150px minmax(0, 1fr)" },
        wordBreak: "break-word"
      }}
    >
      <Typography sx={{ color: "text.secondary", fontSize: "0.84rem", fontWeight: 800 }}>{label}</Typography>
      <Typography>{value}</Typography>
    </Box>
  );
}
