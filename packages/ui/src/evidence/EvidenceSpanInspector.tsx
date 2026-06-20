"use client";

import { Box, Stack, Typography } from "@mui/material";
import type { EvidenceSpan } from "@persona-agent/contracts";

export function EvidenceSpanInspector({ evidenceSpans }: { evidenceSpans: EvidenceSpan[] }) {
  return (
    <Stack spacing={1.5}>
      {evidenceSpans.map((span) => (
        <Box key={span.id} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 2 }}>
          <Typography color="text.secondary" variant="body2">
            {span.id} · {span.sourceSpeakerLabel} · {span.boundRole}
          </Typography>
          <Typography sx={{ mt: 1 }} variant="body1">
            {span.quote}
          </Typography>
        </Box>
      ))}
    </Stack>
  );
}
