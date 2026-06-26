"use client";

import { Alert, Box, Button, Chip, MenuItem, Stack, TextField, Typography } from "@mui/material";
import type { CanonicalTimelineMessage, SourceKind } from "@persona-agent/contracts";

const sourceKindOptions: Array<{ label: string; value: SourceKind; loadLabel: string }> = [
  { label: "Auto-detect .txt", value: "unknown_txt", loadLabel: "Load .txt file" },
  { label: "WeChat .txt", value: "wechat_txt", loadLabel: "Load WeChat .txt" },
  { label: "Feishu .txt", value: "feishu_txt", loadLabel: "Load Feishu .txt" },
  { label: "Meeting .txt", value: "meeting_txt", loadLabel: "Load Meeting .txt" }
];

export interface UploadTimelineReviewProps {
  rawText: string;
  onRawTextChange: (value: string) => void;
  sourceKind: SourceKind;
  onSourceKindChange: (value: SourceKind) => void;
  onNormalize: () => void;
  messages: CanonicalTimelineMessage[];
  sourceSpeakers: string[];
  warnings?: string[];
  isNormalizing?: boolean;
}

export function UploadTimelineReview({
  rawText,
  onRawTextChange,
  sourceKind,
  onSourceKindChange,
  onNormalize,
  messages,
  sourceSpeakers,
  warnings = [],
  isNormalizing = false
}: UploadTimelineReviewProps) {
  const loadLabel = sourceKindOptions.find((option) => option.value === sourceKind)?.loadLabel ?? "Load .txt file";

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <TextField
          fullWidth
          label="Transcript text"
          minRows={8}
          multiline
          onChange={(event) => onRawTextChange(event.target.value)}
          placeholder={"Mentor\n2026/06/19 10:00\n先看证据，再给建议。"}
          value={rawText}
        />
        <Box sx={{ minWidth: { md: 220 } }}>
          <TextField
            fullWidth
            label="Import format"
            onChange={(event) => onSourceKindChange(event.target.value as SourceKind)}
            select
            sx={{ mb: 1 }}
            value={sourceKind}
          >
            {sourceKindOptions.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
          <Button component="label" fullWidth sx={{ mb: 1 }} variant="outlined">
            {loadLabel}
            <input
              accept=".txt,text/plain"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) {
                  return;
                }
                void file.text().then(onRawTextChange);
                event.target.value = "";
              }}
              type="file"
            />
          </Button>
          <Button
            disabled={rawText.trim().length === 0 || isNormalizing}
            fullWidth
            onClick={onNormalize}
            variant="contained"
          >
            Normalize timeline
          </Button>
          {sourceSpeakers.length > 0 ? (
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 2 }}>
              {sourceSpeakers.map((speaker) => (
                <Chip key={speaker} label={speaker} size="small" />
              ))}
            </Box>
          ) : null}
        </Box>
      </Stack>

      {warnings.map((warning) => (
        <Alert key={warning} severity="warning">
          {warning}
        </Alert>
      ))}

      {messages.length > 0 ? (
        <Stack spacing={1}>
          <Typography component="h2" variant="h6">
            Timeline review
          </Typography>
          {messages.map((message) => (
            <Box
              key={message.id}
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
                p: 2
              }}
            >
              <Typography sx={{ fontWeight: 700 }} variant="body2">
                {message.sequenceIndex + 1}. {message.sourceSpeakerLabel}
              </Typography>
              <Typography sx={{ mt: 0.5 }} variant="body1">
                {message.sourceText}
              </Typography>
            </Box>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
}
