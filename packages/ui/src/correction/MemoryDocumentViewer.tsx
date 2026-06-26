"use client";

import { Chip, Paper, Stack, Typography } from "@mui/material";
import type { MemoryDocumentResponse } from "@persona-agent/contracts";

import { MemoryEntrySourceTable } from "./MemoryEntrySourceTable.js";

export function MemoryDocumentViewer({ response }: { response: MemoryDocumentResponse }) {
  return (
    <Stack spacing={3}>
      <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
        <Typography component="h2" variant="h6">
          Memory Document
        </Typography>
        <Typography color="text.secondary" variant="body2">
          Indexer mode: {response.indexerMode}
        </Typography>
        <Typography component="pre" sx={{ whiteSpace: "pre-wrap", mt: 2 }} variant="body2">
          {response.version?.renderedMarkdown ?? "No memory version has been written yet."}
        </Typography>
      </Paper>
      <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
        <Typography component="h2" sx={{ mb: 2 }} variant="h6">
          Source-linked entries
        </Typography>
        <MemoryEntrySourceTable entries={response.entries} />
      </Paper>
      {response.personalityExtraction ? (
        <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography component="h2" sx={{ flex: 1 }} variant="h6">
                Personality extraction
              </Typography>
              <Chip label={response.personalityExtraction.run.status} size="small" />
              <Chip label={response.personalityExtraction.run.dimensionSet} size="small" variant="outlined" />
            </Stack>
            {response.personalityExtraction.signals.map((signal) => (
              <Paper key={signal.id} sx={{ borderRadius: 1, p: 2 }} variant="outlined">
                <Typography sx={{ fontWeight: 700 }} variant="body2">
                  {signal.dimension} · {signal.subjectRole} · {(signal.confidence * 100).toFixed(0)}%
                </Typography>
                <Typography sx={{ mt: 0.5 }} variant="body2">
                  {signal.observedDirection}
                </Typography>
                <Typography color="text.secondary" sx={{ mt: 0.5 }} variant="caption">
                  Evidence: {signal.evidenceSpanIds.join(", ")}
                </Typography>
              </Paper>
            ))}
          </Stack>
        </Paper>
      ) : null}
    </Stack>
  );
}
