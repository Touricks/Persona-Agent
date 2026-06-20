"use client";

import { useState } from "react";
import { Box, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import type { LearnedPatternSummary as LearnedPatternSummaryModel, OrientationAssumptions } from "@persona-agent/contracts";

import { EvidenceDrawer } from "./EvidenceDrawer.js";

export interface LearnedPatternSummaryProps {
  summary: LearnedPatternSummaryModel;
  orientationAssumptions?: OrientationAssumptions | undefined;
  onDisableCard: (cardId: string) => void;
}

export function LearnedPatternSummary({ summary, orientationAssumptions, onDisableCard }: LearnedPatternSummaryProps) {
  const [activeEvidenceIds, setActiveEvidenceIds] = useState<string[]>([]);
  const activeEvidence = summary.evidenceSpans.filter((span) => activeEvidenceIds.includes(span.id));
  const hasOrientation =
    Boolean(orientationAssumptions?.selfOrientation) ||
    Boolean(orientationAssumptions?.targetOrientation) ||
    Boolean(orientationAssumptions?.orientationNotes);

  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ alignItems: { md: "center" } }}>
          <Box sx={{ flex: 1 }}>
            <Typography component="h2" variant="h6">
              Learned pattern summary
            </Typography>
            <Typography color="text.secondary" variant="body2">
              {summary.summary}
            </Typography>
          </Box>
          <Chip color="success" label={`${summary.usableCardCount} usable`} />
          <Chip color="default" label={`${summary.disabledCardCount} disabled`} />
        </Stack>
        {hasOrientation ? (
          <Chip
            color="info"
            label="Orientation assumptions remain weaker than reviewed source evidence."
            sx={{ alignSelf: "flex-start" }}
            variant="outlined"
          />
        ) : null}

        {summary.patterns.map((pattern) => (
          <Box key={pattern.id} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 2 }}>
            <Typography sx={{ fontWeight: 700 }} variant="body1">
              {pattern.title}
            </Typography>
            <Typography sx={{ mt: 0.5 }} variant="body2">
              {pattern.claim}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
              <Button onClick={() => setActiveEvidenceIds(pattern.evidenceSpanIds)} size="small" variant="outlined">
                View evidence
              </Button>
              <Button color="warning" onClick={() => onDisableCard(pattern.id)} size="small">
                Disable
              </Button>
            </Stack>
          </Box>
        ))}
      </Stack>
      <EvidenceDrawer
        evidenceSpans={activeEvidence}
        onClose={() => setActiveEvidenceIds([])}
        open={activeEvidenceIds.length > 0}
      />
    </Paper>
  );
}
