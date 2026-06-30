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
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";

import { AppShell } from "../shell/AppShell";
import {
  createInitialImportFormState,
  inferSourceFormatFromFilename,
  sourceFormatOptions,
  submitConversationImport,
  type ImportFormState,
  type ImportSubmissionResult,
  type ImportWorkspaceMode
} from "./import-client";

type ImportRequestState = "idle" | "submitting";

// Renders the Import page workflow.
export function ImportConversationPage(): ReactNode {
  const [form, setForm] = useState<ImportFormState>(() => createInitialImportFormState());
  const [requestState, setRequestState] = useState<ImportRequestState>("idle");
  const [result, setResult] = useState<ImportSubmissionResult | undefined>(undefined);
  const selectedFormat = sourceFormatOptions.find((option) => option.value === form.sourceFormat) ?? sourceFormatOptions[0];

  // Applies a workspaceId query parameter from a prior Workspace-page creation.
  function applyWorkspaceIdFromUrl(): void {
    const workspaceId = new URLSearchParams(window.location.search).get("workspaceId");
    if (workspaceId !== null && workspaceId.trim().length > 0) {
      setForm((current) => ({
        ...current,
        workspaceMode: "existing",
        workspaceId: workspaceId.trim()
      }));
    }
  }

  useEffect(applyWorkspaceIdFromUrl, []);

  // Updates whether the import creates a workspace or targets an existing workspace id.
  function handleWorkspaceModeChange(_: unknown, mode: ImportWorkspaceMode | null): void {
    if (mode !== null) {
      setForm((current) => ({ ...current, workspaceMode: mode }));
    }
  }

  // Updates the selected parser format.
  function handleSourceFormatChange(event: { target: { value: string } }): void {
    setForm((current) => ({
      ...current,
      sourceFormat: event.target.value === "canonical_jsonl" ? "canonical_jsonl" : "feishu_text"
    }));
  }

  // Updates the existing workspace id field.
  function handleWorkspaceIdChange(event: ChangeEvent<HTMLInputElement>): void {
    setForm((current) => ({ ...current, workspaceId: event.target.value }));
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
    const submissionResult = await submitConversationImport(form);
    setResult(submissionResult);
    setRequestState("idle");
  }

  return (
    <AppShell activeHref="/import">
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1 }}>
            <UploadFileIcon color="primary" fontSize="small" />
            <Typography component="h2" variant="h1">
              Import Conversation
            </Typography>
          </Box>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Add Feishu transcript text or canonical JSONL as a durable workspace source.
          </Typography>
        </Stack>

        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, lg: 7 }}>
            <Card>
              <CardContent>
                <Box component="form" onSubmit={handleSubmit}>
                  <Stack spacing={2.25}>
                    <Stack spacing={1}>
                      <Typography component="h3" variant="h3">
                        Workspace
                      </Typography>
                      <ToggleButtonGroup
                        exclusive
                        aria-label="workspace mode"
                        color="primary"
                        onChange={handleWorkspaceModeChange}
                        size="small"
                        value={form.workspaceMode}
                      >
                        <ToggleButton value="new">Create workspace</ToggleButton>
                        <ToggleButton value="existing">Existing ID</ToggleButton>
                      </ToggleButtonGroup>
                      {form.workspaceMode === "existing" ? (
                        <TextField
                          fullWidth
                          label="Workspace ID"
                          onChange={handleWorkspaceIdChange}
                          size="small"
                          value={form.workspaceId}
                        />
                      ) : (
                        <Alert severity="info">
                          A workspace is created through the Product API before the source import starts.
                        </Alert>
                      )}
                    </Stack>

                    <Divider />

                    <Stack spacing={1.5}>
                      <Typography component="h3" variant="h3">
                        Source
                      </Typography>
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 12, sm: 5 }}>
                          <FormControl fullWidth size="small">
                            <InputLabel id="source-format-label">Source format</InputLabel>
                            <Select
                              label="Source format"
                              labelId="source-format-label"
                              onChange={handleSourceFormatChange}
                              value={form.sourceFormat}
                            >
                              {sourceFormatOptions.map((option) => (
                                <MenuItem key={option.value} value={option.value}>
                                  {option.label}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                        </Grid>
                        <Grid size={{ xs: 12, sm: 7 }}>
                          <TextField fullWidth label="Filename" onChange={handleFilenameChange} size="small" value={form.filename} />
                        </Grid>
                      </Grid>
                      <Typography sx={{ color: "text.secondary" }}>{selectedFormat?.helperText}</Typography>
                      <Button component="label" startIcon={<UploadFileIcon />} sx={{ alignSelf: "flex-start" }} variant="outlined">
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
                      <TextField
                        fullWidth
                        label="Paste raw text"
                        minRows={10}
                        multiline
                        onChange={handleRawTextChange}
                        value={form.rawText}
                      />
                    </Stack>

                    <Button
                      disabled={requestState === "submitting"}
                      endIcon={<ArrowForwardIcon />}
                      sx={{ alignSelf: "flex-start" }}
                      type="submit"
                      variant="contained"
                    >
                      {requestState === "submitting" ? "Importing" : "Import source"}
                    </Button>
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
      <Card>
        <CardContent>
          <Stack spacing={1.2}>
            <Typography component="h3" variant="h3">
              Import result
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
      ? `${result.importResponse.speakerCount} source speakers`
      : "speaker detection unavailable";

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h3" variant="h3">
              Import complete
            </Typography>
            <Chip color={sourceDocument.parseStatus === "warning" ? "warning" : "success"} label={sourceDocument.parseStatus} size="small" />
          </Box>
          <ResultRow label="sourceDocumentId" value={sourceDocument.id} />
          <ResultRow label="filename" value={sourceDocument.filename ?? "filename unavailable"} />
          <ResultRow label="workspaceId" value={result.workspaceId} />
          <ResultRow label="messages" value={`${result.importResponse.canonicalMessageCount} canonical messages`} />
          <ResultRow label="speakers" value={speakerLabel} />
          <ResultRow label="quality" value={`${importQuality.status}, ${importQuality.warnings.length} warnings`} />
          <Alert severity="success">
            <Typography component="p" sx={{ fontWeight: 800 }}>
              Next action
            </Typography>
            <Typography component="p">
              Review import in Trace, then continue to Speaker Binding when the imported speakers look correct.
            </Typography>
          </Alert>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
            <Button
              LinkComponent={Link}
              href={`/workspaces/${encodeURIComponent(result.workspaceId)}/trace`}
              size="small"
              variant="contained"
            >
              Review import in Trace
            </Button>
            <Button LinkComponent={Link} href="/roles" size="small" variant="outlined">
              Speaker Binding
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
