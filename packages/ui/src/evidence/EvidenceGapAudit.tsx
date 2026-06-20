"use client";

import { Alert, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import type { EvidenceGap } from "@persona-agent/contracts";

export function EvidenceGapAudit({ gaps }: { gaps: EvidenceGap[] }) {
  return (
    <Stack spacing={3}>
      <Alert severity="info">Unsupported questions stay as follow-up gaps, not attitude cards.</Alert>
      <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
        <Stack spacing={2}>
          <Typography component="h2" variant="h6">
            Evidence gaps
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Question</TableCell>
                <TableCell>Mode</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Similar</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {gaps.map((gap) => (
                <TableRow key={gap.id}>
                  <TableCell>{gap.questionText}</TableCell>
                  <TableCell>{gap.answerMode}</TableCell>
                  <TableCell>
                    <Chip label={gap.status} size="small" />
                  </TableCell>
                  <TableCell>{gap.similarQuestionCount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Stack>
      </Paper>
    </Stack>
  );
}
