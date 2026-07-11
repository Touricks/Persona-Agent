// Client-rendered import workflow for Feishu text and canonical JSONL sources.

"use client";

import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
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
import type { SourceFormat } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { AppShell } from "../shell/AppShell";
import { PageScrollShell } from "../shell/PageScrollShell";
import {
  buildCanonicalFixItPrompt,
  CANONICAL_CONVERSION_PROMPT,
  CANONICAL_EXAMPLE_LINE,
  CANONICAL_FIELD_REFERENCE
} from "./canonical-conversion-prompt";
import {
  createInitialImportFormState,
  inferSourceFormatFromFilename,
  sourceFormatOptions,
  submitConversationImport,
  type ImportFormState,
  type ImportSubmissionResult
} from "./import-client";

type ImportRequestState = "idle" | "submitting";

// Maps a source format enum to its translated label / helper key (labels live in the import namespace).
function sourceFormatLabelKey(value: SourceFormat): string {
  return value === "canonical_jsonl" ? "format.canonicalJsonl.label" : "format.feishuText.label";
}

function sourceFormatHelperKey(value: SourceFormat): string {
  return value === "canonical_jsonl" ? "format.canonicalJsonl.helper" : "format.feishuText.helper";
}

interface ImportConversationPageProps {
  workspaceId: string;
}

// Renders the Import page workflow.
export function ImportConversationPage({ workspaceId }: ImportConversationPageProps): ReactNode {
  const { t } = useTranslation("import");
  const [form, setForm] = useState<ImportFormState>(() => createInitialImportFormState());
  const [requestState, setRequestState] = useState<ImportRequestState>("idle");
  const [result, setResult] = useState<ImportSubmissionResult | undefined>(undefined);
  const [submittedFormat, setSubmittedFormat] = useState<SourceFormat | undefined>(undefined);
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
    setSubmittedFormat(form.sourceFormat);
    const submissionResult = await submitConversationImport(workspaceId, form);
    setResult(submissionResult);
    setRequestState("idle");
  }

  return (
    <AppShell activeRoute="import" workspaceId={workspaceId}>
      <PageScrollShell
        header={
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            {t("page.title")}
          </Typography>
        }
        screenLabel="Import"
        widthMode="workspace"
      >
        <Box
          data-container-query-min-width="1040"
          data-testid="import-workspace-layout"
          sx={{
            display: "grid",
            gap: 2.75,
            gridTemplateColumns: "minmax(0, 1fr)",
            minHeight: 0,
            "@container (min-width: 1040px)": {
              gridTemplateColumns: "minmax(0, 7fr) minmax(0, 5fr)",
              height: "100%",
              overflow: "hidden"
            }
          }}
        >
          <Box sx={{ minHeight: 0, "@container (min-width: 1040px)": { height: "100%" } }}>
            <Box
              component="form"
              data-testid="import-source-intake"
              onSubmit={handleSubmit}
              sx={{
                ...glassPanelSx,
                borderColor: "rgba(16, 185, 129, 0.30)",
                "@container (min-width: 1040px)": { height: "100%", overflowY: "auto" }
              }}
            >
              <Stack spacing={2.2}>
                <Grid container spacing={1.5}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography sx={fieldLabelSx}>{t("form.sourceFormatLabel")}</Typography>
                    <ToggleButtonGroup
                      aria-label={t("form.sourceFormatAria")}
                      exclusive
                      fullWidth
                      onChange={(_event, nextValue: string | null) => handleSourceFormatChange(nextValue)}
                      size="small"
                      sx={formatToggleSx}
                      value={form.sourceFormat}
                    >
                      {sourceFormatOptions.map((option) => (
                        <ToggleButton aria-label={t(sourceFormatLabelKey(option.value))} key={option.value} value={option.value}>
                          {t(sourceFormatLabelKey(option.value))}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Typography sx={fieldLabelSx}>{t("form.filenameLabel")}</Typography>
                    <TextField fullWidth onChange={handleFilenameChange} size="small" sx={textFieldSx} value={form.filename} />
                  </Grid>
                </Grid>

                <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{t(sourceFormatHelperKey(form.sourceFormat))}</Typography>

                {form.sourceFormat === "canonical_jsonl" ? <CanonicalConversionGuide /> : null}

                <Box
                  sx={{
                    alignItems: "center",
                    background: "rgba(255, 255, 255, 0.025)",
                    border: "1.5px dashed rgba(16, 185, 129, 0.32)",
                    borderRadius: 3,
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 1.75,
                    p: 2.35
                  }}
                >
                  <Box
                    aria-hidden="true"
                    sx={{
                      alignItems: "center",
                      background: "linear-gradient(135deg, #10b981, #3b82f6)",
                      borderRadius: "50%",
                      boxShadow: "0 0 22px rgba(16, 185, 129, 0.42)",
                      color: "#05070f",
                      display: "flex",
                      flexShrink: 0,
                      height: 42,
                      justifyContent: "center",
                      width: 42
                    }}
                  >
                    <UploadFileIcon fontSize="small" />
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 210 }}>
                    <Typography sx={{ fontWeight: 900 }}>{t("dropzone.title")}</Typography>
                    <Typography sx={{ color: "text.secondary", fontSize: "0.78rem", mt: 0.25 }}>
                      {t("dropzone.hint", { format: t(sourceFormatLabelKey(form.sourceFormat)) })}
                    </Typography>
                  </Box>
                  <Button component="label" startIcon={<UploadFileIcon />} sx={{ flexShrink: 0 }} variant="outlined">
                    {t("dropzone.uploadFile")}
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
                </Box>

                <TextField
                  fullWidth
                  label={t("form.transcriptLabel")}
                  maxRows={16}
                  minRows={11}
                  multiline
                  onChange={handleRawTextChange}
                  sx={transcriptFieldSx}
                  value={form.rawText}
                />

                <Stack
                  data-testid="import-action-row"
                  direction={{ xs: "column", sm: "row" }}
                  spacing={1.25}
                  sx={{ alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}
                >
                  <Chip label={t("form.uploadedConversationTag")} size="small" sx={{ bgcolor: "rgba(255, 255, 255, 0.06)", color: "text.secondary", width: "fit-content" }} />
                  <Button disabled={requestState === "submitting"} endIcon={<ArrowForwardIcon />} type="submit" variant="contained">
                    {requestState === "submitting" ? t("form.importing") : t("form.submit")}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </Box>

          <Box sx={{ minHeight: 0, "@container (min-width: 1040px)": { height: "100%", overflowY: "auto" } }}>
            <ImportResultPanel result={result} sourceFormat={submittedFormat} />
          </Box>
        </Box>
      </PageScrollShell>
    </AppShell>
  );
}

interface CopyPromptButtonProps {
  label: string;
  copiedLabel: string;
  promptText: string;
  variant?: "contained" | "outlined";
}

// Renders a button that copies a prompt into the clipboard with short-lived feedback.
function CopyPromptButton({ label, copiedLabel, promptText, variant = "contained" }: CopyPromptButtonProps): ReactNode {
  const [copied, setCopied] = useState(false);

  // Writes the prompt to the clipboard and flashes the copied state.
  async function handleCopy(): Promise<void> {
    await navigator.clipboard.writeText(promptText);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  }

  return (
    <Button
      onClick={() => {
        void handleCopy();
      }}
      size="small"
      startIcon={<ContentCopyIcon />}
      sx={{ flexShrink: 0, width: "fit-content" }}
      variant={variant}
    >
      {copied ? copiedLabel : label}
    </Button>
  );
}

// Renders the canonical JSONL conversion guide with the copyable prompt for
// converting arbitrary material with the user's own AI agent, plus a
// collapsible field reference.
export function CanonicalConversionGuide(): ReactNode {
  const { t } = useTranslation("import");
  const [referenceOpen, setReferenceOpen] = useState(false);

  return (
    <Box data-testid="canonical-conversion-guide" sx={conversionGuideSx}>
      <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1.25 }}>
        <Box sx={{ flex: 1, minWidth: 200 }}>
          <Typography sx={{ fontWeight: 800 }}>{t("canonical.convertTitle")}</Typography>
          <Typography sx={{ color: "text.secondary", fontSize: "0.78rem", mt: 0.25 }}>
            {t("canonical.convertHint")}
          </Typography>
        </Box>
        <CopyPromptButton copiedLabel={t("canonical.copied")} label={t("canonical.copyPrompt")} promptText={CANONICAL_CONVERSION_PROMPT} />
      </Box>
      <Button
        endIcon={<ExpandMoreIcon sx={{ transform: referenceOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />}
        onClick={() => {
          setReferenceOpen((open) => !open);
        }}
        size="small"
        sx={{ color: "#8a93a8", mt: 0.75, width: "fit-content" }}
      >
        {t("canonical.fieldReference")}
      </Button>
      <Collapse in={referenceOpen}>
        <Stack spacing={1.25} sx={{ pt: 1 }}>
          <Typography sx={fieldLabelSx}>{t("canonical.oneJsonPerLine")}</Typography>
          {CANONICAL_FIELD_REFERENCE.map((row) => (
            <Box key={row.field} sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "168px minmax(0, 1fr)" } }}>
              <Typography sx={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.78rem" }}>
                {row.field}
                {row.required ? " *" : ""}
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>{t(`canonical.fields.${row.field}`)}</Typography>
            </Box>
          ))}
          <Typography sx={{ ...fieldLabelSx, mt: 0.5 }}>{t("canonical.exampleLine")}</Typography>
          <Box component="pre" sx={exampleLineSx}>
            {CANONICAL_EXAMPLE_LINE}
          </Box>
        </Stack>
      </Collapse>
    </Box>
  );
}

interface ImportResultPanelProps {
  result: ImportSubmissionResult | undefined;
  sourceFormat?: SourceFormat | undefined;
}

// Renders success, error, and empty import result states.
export function ImportResultPanel({ result, sourceFormat }: ImportResultPanelProps): ReactNode {
  const { t } = useTranslation("import");
  if (result === undefined) {
    return (
      <Box data-testid="import-result-panel" sx={glassPanelSx}>
        <Stack spacing={1.2}>
          <Typography component="h2" sx={panelEyebrowSx}>
            {t("result.eyebrow")}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
            {t("result.empty")}
          </Typography>
        </Stack>
      </Box>
    );
  }

  if (result.status === "error") {
    return <ImportErrorPanel result={result} sourceFormat={sourceFormat} />;
  }

  const sourceDocument = result.importResponse.sourceDocument;
  const importQuality = result.importResponse.importQuality.report;
  const speakerLabel =
    result.importResponse.speakerCount > 0
      ? t("result.speakersDetected", { speakerCount: result.importResponse.speakerCount })
      : t("result.speakerUnavailable");
  const qualityWarnings = importQuality.warnings;

  return (
    <Box data-testid="import-result-panel" sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
          <Typography component="h2" sx={panelEyebrowSx}>
            {t("result.eyebrow")}
          </Typography>
          <Chip
            label={t(`status.parse.${sourceDocument.parseStatus}`, { defaultValue: sourceDocument.parseStatus })}
            size="small"
            sx={sourceDocument.parseStatus === "warning" ? warningChipSx : successChipSx}
          />
        </Box>
        <Typography component="h3" variant="h3">
          {t("result.complete")}
        </Typography>
        <ResultRow label={t("common:terms.source")} value={sourceDocument.id} />
        <ResultRow label={t("result.row.filename")} value={sourceDocument.filename ?? t("result.filenameUnavailable")} />
        <ResultRow
          label={t("result.row.sourceStatus")}
          value={t(`status.lifecycle.${sourceDocument.lifecycleStatus}`, { defaultValue: sourceDocument.lifecycleStatus })}
        />
        <ResultRow
          label={t("result.row.parseStatus")}
          value={t(`status.parse.${sourceDocument.parseStatus}`, { defaultValue: sourceDocument.parseStatus })}
        />
        <ResultRow label={t("result.row.messages")} value={t("result.canonicalMessages", { messageCount: result.importResponse.canonicalMessageCount })} />
        <ResultRow label={t("result.row.speakers")} value={speakerLabel} />
        <ResultRow
          label={t("result.row.quality")}
          value={t("result.qualitySummary", {
            status: t(`status.parse.${importQuality.status}`, { defaultValue: importQuality.status }),
            warningCount: qualityWarnings.length
          })}
        />
        {qualityWarnings.length === 0 ? null : (
          <Alert severity="warning">
            <Typography component="p" sx={{ fontWeight: 800 }}>
              {t("result.qualityWarnings")}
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
            {t("result.goToRoles")}
          </Button>
          <Button LinkComponent={Link} href={`/workspaces/${encodeURIComponent(result.workspaceId)}/trace`} size="small" variant="outlined">
            {t("result.openTrace")}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}

interface ImportErrorPanelProps {
  result: Extract<ImportSubmissionResult, { status: "error" }>;
  sourceFormat?: SourceFormat | undefined;
}

// Renders API dependency, validation, and import failure states.
function ImportErrorPanel({ result, sourceFormat }: ImportErrorPanelProps): ReactNode {
  const { t } = useTranslation("import");
  const title = result.errorCode === "API_DEPENDENCY_MISSING" ? t("error.dependencyMissing") : t("error.failed");
  const showFixItPrompt = result.errorCode === "SOURCE_IMPORT_PARSE_ERROR" && sourceFormat === "canonical_jsonl";

  return (
    <Box data-testid="import-result-panel" sx={glassPanelSx}>
      <Stack spacing={1.4}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("result.eyebrow")}
        </Typography>
        <Alert severity={result.errorCode === "CLIENT_VALIDATION_ERROR" ? "warning" : "error"}>
          <Typography component="p" sx={{ fontWeight: 800 }}>
            {title}
          </Typography>
          <Typography component="p">{result.message}</Typography>
        </Alert>
        <ResultRow label={t("error.rowCode")} value={result.errorCode} />
        {result.statusCode !== undefined ? <ResultRow label={t("error.rowStatus")} value={String(result.statusCode)} /> : null}
        {result.issues?.map((issue) => <ResultRow key={`${issue.path}:${issue.message}`} label={issue.path} value={issue.message} />)}
        {showFixItPrompt ? (
          <Stack data-testid="canonical-fixit-prompt" spacing={0.75} sx={{ pt: 0.5 }}>
            <CopyPromptButton
              copiedLabel={t("canonical.copied")}
              label={t("canonical.copyFixit")}
              promptText={buildCanonicalFixItPrompt({ message: result.message, issues: result.issues })}
              variant="outlined"
            />
            <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
              {t("canonical.fixitHint")}
            </Typography>
          </Stack>
        ) : null}
      </Stack>
    </Box>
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
        borderTop: "1px solid rgba(255, 255, 255, 0.08)",
        display: "grid",
        gap: 1,
        gridTemplateColumns: { xs: "1fr", sm: "118px minmax(0, 1fr)" },
        pt: 1,
        wordBreak: "break-word"
      }}
    >
      <Typography sx={{ color: "#8a93a8", fontSize: "0.72rem", fontWeight: 900, textTransform: "uppercase" }}>{label}</Typography>
      <Typography sx={{ color: "#f5f7fb" }}>{value}</Typography>
    </Box>
  );
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 3,
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
} as const;

const fieldLabelSx = {
  color: "#8a93a8",
  fontSize: "0.72rem",
  fontWeight: 900,
  mb: 0.7,
  textTransform: "uppercase"
} as const;

const panelEyebrowSx = {
  color: "#8a93a8",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
} as const;

const textFieldSx = {
  "& .MuiOutlinedInput-root": {
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 2
  }
} as const;

const transcriptFieldSx = {
  "& .MuiInputBase-input": {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontSize: "0.8rem",
    lineHeight: 1.6
  },
  "& .MuiOutlinedInput-root": {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 3
  }
} as const;

const formatToggleSx = {
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.10)",
  borderRadius: 2,
  p: 0.5,
  "& .MuiToggleButton-root": {
    border: 0,
    borderRadius: 1.5,
    color: "#aab2c3",
    fontWeight: 800
  },
  "& .Mui-selected": {
    background: "linear-gradient(135deg, #10b981, #3b82f6)",
    color: "#05070f"
  }
} as const;

const conversionGuideSx = {
  background: "rgba(255, 255, 255, 0.025)",
  border: "1px solid rgba(59, 130, 246, 0.28)",
  borderRadius: 3,
  p: 1.75
} as const;

const exampleLineSx = {
  background: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: 2,
  color: "#c9d2e4",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  fontSize: "0.74rem",
  lineHeight: 1.5,
  m: 0,
  overflowX: "auto",
  p: 1.25,
  whiteSpace: "pre"
} as const;

const successChipSx = {
  bgcolor: "rgba(52, 211, 153, 0.15)",
  color: "#6ee7b7"
} as const;

const warningChipSx = {
  bgcolor: "rgba(251, 191, 36, 0.14)",
  color: "#fcd34d"
} as const;
