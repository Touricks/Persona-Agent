"use client";

import { Box, Drawer, Stack, Typography } from "@mui/material";
import type { EvidenceSpan } from "@persona-agent/contracts";

export interface EvidenceDrawerProps {
  open: boolean;
  onClose: () => void;
  evidenceSpans: EvidenceSpan[];
}

export function EvidenceDrawer({ open, onClose, evidenceSpans }: EvidenceDrawerProps) {
  return (
    <Drawer anchor="right" onClose={onClose} open={open}>
      <Box sx={{ width: { xs: 320, sm: 420 }, p: 3 }}>
        <Typography component="h2" variant="h6">
          Evidence
        </Typography>
        <Stack spacing={2} sx={{ mt: 2 }}>
          {evidenceSpans.map((span) => (
            <Box key={span.id} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 2 }}>
              <Typography color="text.secondary" variant="body2">
                {span.sourceSpeakerLabel} · {span.boundRole} · {span.supportKind}
              </Typography>
              <Typography sx={{ mt: 1 }} variant="body1">
                {span.quote}
              </Typography>
            </Box>
          ))}
        </Stack>
      </Box>
    </Drawer>
  );
}
