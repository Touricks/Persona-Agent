"use client";

import { Paper, Stack, Typography } from "@mui/material";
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
    </Stack>
  );
}
