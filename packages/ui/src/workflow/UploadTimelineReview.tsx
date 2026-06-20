"use client";

import { Alert, Box, Button, Chip, Stack, TextField, Typography } from "@mui/material";
import type { CanonicalTimelineMessage } from "@persona-agent/contracts";

export interface UploadTimelineReviewProps {
  rawText: string;
  onRawTextChange: (value: string) => void;
  onNormalize: () => void;
  messages: CanonicalTimelineMessage[];
  sourceSpeakers: string[];
  warnings?: string[];
  isNormalizing?: boolean;
}

export function UploadTimelineReview({
  rawText,
  onRawTextChange,
  onNormalize,
  messages,
  sourceSpeakers,
  warnings = [],
  isNormalizing = false
}: UploadTimelineReviewProps) {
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
