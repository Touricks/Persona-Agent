"use client";

import { useRef, useState } from "react";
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
import { ImportQualityPanel } from "@persona-agent/ui";
import { sourceImportResponseSchema, type SourceImportResponse } from "@persona-agent/contracts";

import { useWorkspace, WorkspaceTextField } from "../workspace-context";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8787";

export default function ImportPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { validationError, workspaceId } = useWorkspace();
  const [filename, setFilename] = useState("");
  const [importFormat, setImportFormat] = useState<"feishu_txt" | "jsonl">("feishu_txt");
  const [rawText, setRawText] = useState("");
  const [state, setState] = useState<"empty" | "loading" | "ready" | "failed">("empty");
  const [response, setResponse] = useState<SourceImportResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  async function submitImport() {
    setState("loading");
    setErrorMessage("");
    setResponse(null);

    try {
      const apiResponse = await fetch(`${apiBaseUrl}/api/workspaces/${encodeURIComponent(workspaceId)}/sources`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          importFormat,
          rawText,
          ...(filename ? { filename } : {})
        })
      });

      const json = await apiResponse.json();
      if (!apiResponse.ok) {
        throw new Error(json?.error?.message ?? "Import request failed.");
      }

      setResponse(sourceImportResponseSchema.parse(json));
      setState("ready");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Import request failed.");
      setState("failed");
    }
  }

  async function handleFile(file: File) {
    setFilename(file.name);
    setRawText(await file.text());
  }

  return (
    <Container component="main" maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
      <Stack spacing={3}>
        <Box>
          <Typography color="text.secondary" sx={{ fontWeight: 700 }} variant="overline">
            Source Import
          </Typography>
          <Typography component="h1" variant="h4">
            Import Quality
          </Typography>
        </Box>

        <Paper component="form" sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2.5}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr 1fr" } }}>
              <WorkspaceTextField autoSave required />
              <FormControl>
                <InputLabel id="import-format-label">Format</InputLabel>
                <Select
                  label="Format"
                  labelId="import-format-label"
                  onChange={(event) => setImportFormat(event.target.value as "feishu_txt" | "jsonl")}
                  value={importFormat}
                >
                  <MenuItem value="feishu_txt">Feishu txt</MenuItem>
                  <MenuItem value="jsonl">JSONL</MenuItem>
                </Select>
              </FormControl>
              <TextField label="Filename" onChange={(event) => setFilename(event.target.value)} value={filename} />
            </Box>

            <input
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void handleFile(file);
                }
              }}
              ref={fileInputRef}
              type="file"
            />
            <Button onClick={() => fileInputRef.current?.click()} variant="outlined">
              Upload Source
            </Button>

            <TextField
              label="Raw source text"
              minRows={8}
              multiline
              onChange={(event) => setRawText(event.target.value)}
              required
              value={rawText}
            />

            {state === "failed" ? <Alert severity="error">{errorMessage}</Alert> : null}

            <Button
              disabled={state === "loading" || rawText.trim().length === 0 || Boolean(validationError)}
              onClick={submitImport}
              variant="contained"
            >
              Import
            </Button>
          </Stack>
        </Paper>

        <ImportQualityPanel
          state={state}
          {...(errorMessage ? { errorMessage } : {})}
          {...(response
            ? {
                importQuality: response.data.importQuality,
                speakerBindings: response.data.speakerBindings,
                timelineCount: response.data.timelineMessages.length
              }
            : {})}
        />
      </Stack>
    </Container>
  );
}
