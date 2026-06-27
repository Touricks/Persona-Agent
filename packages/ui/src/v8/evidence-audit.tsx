"use client";

import {
  Alert,
  Box,
  Chip,
  Divider,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from "@mui/material";
import type { EvidenceRef, EvidenceWindow, ObservationRecord } from "@persona-agent/contracts";

export interface EvidenceAuditPanelProps {
  status: "empty" | "loading" | "ready" | "failed" | "rejected";
  evidenceWindows?: EvidenceWindow[];
  rawOutput?: unknown;
  observationRecord?: ObservationRecord;
  evidenceRefs?: EvidenceRef[];
  rejectionReason?: string;
  errorMessage?: string;
}

export function EvidenceAuditPanel(props: EvidenceAuditPanelProps) {
  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2.5}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography component="h2" variant="h6">
            Evidence Audit
          </Typography>
          <Chip color={statusColor(props.status)} label={props.status} size="small" />
        </Stack>

        {props.status === "empty" ? <Alert severity="info">No evidence audit run is loaded.</Alert> : null}
        {props.status === "failed" ? <Alert severity="error">{props.errorMessage ?? "Evidence audit failed."}</Alert> : null}
        {props.status === "rejected" ? (
          <Alert severity="warning">{props.rejectionReason ?? "Candidate observation was rejected."}</Alert>
        ) : null}

        {props.evidenceWindows?.length ? (
          <Table aria-label="Evidence windows" size="small">
            <TableHead>
              <TableRow>
                <TableCell>Window</TableCell>
                <TableCell>Messages</TableCell>
                <TableCell>Reason</TableCell>
                <TableCell>Unresolved speakers</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {props.evidenceWindows.map((window) => (
                <TableRow key={window.id}>
                  <TableCell>{window.id}</TableCell>
                  <TableCell>{window.messageIds.length}</TableCell>
                  <TableCell>{window.buildReason}</TableCell>
                  <TableCell>{window.unresolvedSpeakerLabels.join(", ") || "none"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}

        {props.observationRecord ? (
          <Box>
            <Typography component="h3" variant="subtitle1">
              Observation
            </Typography>
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 1 }}>
              <Chip label={props.observationRecord.validationStatus} size="small" />
              <Chip label={props.observationRecord.domain} size="small" />
              <Chip label={props.observationRecord.patternKey.key} size="small" />
            </Stack>
            <Typography sx={{ mt: 1 }} variant="body2">
              {props.observationRecord.claim}
            </Typography>
          </Box>
        ) : null}

        {props.evidenceRefs?.length ? (
          <Table aria-label="Evidence refs" size="small">
            <TableHead>
              <TableRow>
                <TableCell>Message</TableCell>
                <TableCell>Quote</TableCell>
                <TableCell>Dedupe</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {props.evidenceRefs.map((ref) => (
                <TableRow key={ref.id}>
                  <TableCell>{ref.canonicalMessageId}</TableCell>
                  <TableCell>{ref.quote}</TableCell>
                  <TableCell>{ref.dedupeKey}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}

        {props.rawOutput ? (
          <>
            <Divider />
            <Typography component="h3" variant="subtitle1">
              Raw Output
            </Typography>
            <Box
              component="pre"
              sx={{
                bgcolor: "grey.100",
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1,
                m: 0,
                overflowX: "auto",
                p: 2,
                whiteSpace: "pre-wrap"
              }}
            >
              {JSON.stringify(props.rawOutput, null, 2)}
            </Box>
          </>
        ) : null}
      </Stack>
    </Paper>
  );
}

function statusColor(status: EvidenceAuditPanelProps["status"]) {
  if (status === "ready") {
    return "success";
  }
  if (status === "failed") {
    return "error";
  }
  if (status === "rejected") {
    return "warning";
  }
  return "default";
}
