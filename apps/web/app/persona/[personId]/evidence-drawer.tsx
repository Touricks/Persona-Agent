"use client";

import {
  Alert,
  Box,
  Button,
  Chip,
  Drawer,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from "@mui/material";
import type {
  CanonicalTimelineMessage,
  EvidenceRef,
  EvidenceWindow,
  ObservationRecord,
  PersonaDocument
} from "@persona-agent/contracts";

export interface PersonaEvidenceTrace {
  observationRecords: ObservationRecord[];
  evidenceRefs: EvidenceRef[];
  evidenceWindows: EvidenceWindow[];
  timelineMessages: CanonicalTimelineMessage[];
}

export interface PersonaEvidenceDrawerProps {
  open: boolean;
  personaDocument: PersonaDocument | undefined;
  evidenceTrace: PersonaEvidenceTrace | undefined;
  onClose(): void;
}

export function PersonaEvidenceDrawer(props: PersonaEvidenceDrawerProps) {
  const evidenceRefIds =
    props.personaDocument?.coreProfile.identityFacts.flatMap((fact) => [
      ...fact.assertionEvidenceRefIds,
      ...(fact.confirmationEvidenceRefIds ?? [])
    ]) ?? [];
  const traceRows = evidenceRefIds.map((evidenceRefId) => buildTraceRow(evidenceRefId, props.evidenceTrace));

  return (
    <Drawer anchor="right" onClose={props.onClose} open={props.open}>
      <Box sx={{ maxWidth: "100vw", p: 3, width: 720 }}>
        <Stack spacing={2}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <Typography component="h2" variant="h6">
              Evidence Drawer
            </Typography>
            <Button onClick={props.onClose}>Close</Button>
          </Stack>
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
            {evidenceRefIds.map((evidenceRefId) => (
              <Chip key={evidenceRefId} label={evidenceRefId} />
            ))}
            {!evidenceRefIds.length ? <Chip label="no evidence refs" /> : null}
          </Stack>

          {props.evidenceTrace ? (
            <Table aria-label="Persona evidence trace" size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Observation</TableCell>
                  <TableCell>EvidenceRef</TableCell>
                  <TableCell>Window</TableCell>
                  <TableCell>Source span</TableCell>
                  <TableCell>Quote</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {traceRows.map((row) => (
                  <TableRow key={row.evidenceRefId}>
                    <TableCell>{row.observationId ?? "unlinked"}</TableCell>
                    <TableCell>{row.evidenceRefId}</TableCell>
                    <TableCell>{row.windowId ?? "unlinked"}</TableCell>
                    <TableCell>{row.sourceSpan ?? "unlinked"}</TableCell>
                    <TableCell>{row.quote ?? "unlinked"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Alert severity="info">Refresh the evidence trace to inspect observation, window, source span, and quote path.</Alert>
          )}
        </Stack>
      </Box>
    </Drawer>
  );
}

function buildTraceRow(evidenceRefId: string, trace: PersonaEvidenceTrace | undefined) {
  const evidenceRef = trace?.evidenceRefs.find((candidate) => candidate.id === evidenceRefId);
  const observation = trace?.observationRecords.find(
    (candidate) =>
      candidate.evidenceRefIds.includes(evidenceRefId as never) || candidate.counterEvidenceRefIds.includes(evidenceRefId as never)
  );
  const window = evidenceRef
    ? trace?.evidenceWindows.find((candidate) => candidate.id === evidenceRef.evidenceWindowId)
    : undefined;
  const message = evidenceRef
    ? trace?.timelineMessages.find((candidate) => candidate.id === evidenceRef.canonicalMessageId)
    : undefined;

  return {
    evidenceRefId,
    observationId: observation?.id,
    windowId: window?.id,
    sourceSpan: evidenceRef
      ? `${evidenceRef.sourceSpan.startOffset}-${evidenceRef.sourceSpan.endOffset}`
      : message
        ? `${message.sourceSpan.startOffset}-${message.sourceSpan.endOffset}`
        : undefined,
    quote: evidenceRef?.quote
  };
}
