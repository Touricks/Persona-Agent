"use client";

import {
  Alert,
  Box,
  Chip,
  Divider,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from "@mui/material";
import type { ImportQualityReportContract, SpeakerPersonBinding } from "@persona-agent/contracts";

export interface ImportQualityPanelProps {
  state: "empty" | "loading" | "ready" | "failed" | "discarded";
  importQuality?: ImportQualityReportContract;
  speakerBindings?: SpeakerPersonBinding[];
  timelineCount?: number;
  errorMessage?: string;
}

export function ImportQualityPanel(props: ImportQualityPanelProps) {
  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2.5}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography component="h2" variant="h6">
            Import Quality
          </Typography>
          <Chip color={statusColor(props.state)} label={props.state} size="small" />
        </Stack>

        {props.state === "loading" ? <LinearProgress aria-label="Import loading" /> : null}
        {props.state === "empty" ? <Alert severity="info">No source has been imported in this view.</Alert> : null}
        {props.state === "failed" ? <Alert severity="error">{props.errorMessage ?? "Import failed."}</Alert> : null}
        {props.state === "discarded" ? <Alert severity="warning">This source has been discarded before merge.</Alert> : null}

        {props.importQuality ? (
          <Stack spacing={2}>
            <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(4, 1fr)" } }}>
              <Metric label="Messages" value={props.importQuality.messageCount} />
              <Metric label="Speakers" value={props.importQuality.speakerCount} />
              <Metric label="Warnings" value={props.importQuality.warningCount} />
              <Metric label="Unresolved replies" value={props.importQuality.unresolvedReplyCount} />
            </Box>

            <Divider />

            <Table aria-label="Import speaker quality" size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Source speaker</TableCell>
                  <TableCell align="right">Messages</TableCell>
                  <TableCell>Binding</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {props.importQuality.speakers.map((speaker) => {
                  const binding = props.speakerBindings?.find(
                    (candidate) => candidate.sourceSpeakerLabel === speaker.sourceSpeakerLabel
                  );
                  return (
                    <TableRow key={speaker.sourceSpeakerLabel}>
                      <TableCell>{speaker.sourceSpeakerLabel}</TableCell>
                      <TableCell align="right">{speaker.messageCount}</TableCell>
                      <TableCell>{binding ? <Chip label={binding.status} size="small" /> : null}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <Typography color="text.secondary" variant="body2">
              {props.timelineCount ?? props.importQuality.messageCount} canonical timeline messages are available.
            </Typography>
          </Stack>
        ) : null}
      </Stack>
    </Paper>
  );
}

export interface BindingLensSummaryProps {
  personId?: string;
  bindingStatus?: string;
  analysisLensId?: string;
  correctionMessageId?: string;
}

export function BindingLensSummary(props: BindingLensSummaryProps) {
  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2}>
        <Typography component="h2" variant="h6">
          Binding And Lens State
        </Typography>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
          <Chip label={props.personId ? `person ${props.personId}` : "person pending"} />
          <Chip label={props.bindingStatus ? `binding ${props.bindingStatus}` : "binding pending"} />
          <Chip label={props.analysisLensId ? `lens ${props.analysisLensId}` : "lens pending"} />
          <Chip label={props.correctionMessageId ? `correction ${props.correctionMessageId}` : "correction pending"} />
        </Stack>
      </Stack>
    </Paper>
  );
}

function Metric(props: { label: string; value: number }) {
  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1.5 }}>
      <Typography color="text.secondary" variant="caption">
        {props.label}
      </Typography>
      <Typography sx={{ fontVariantNumeric: "tabular-nums" }} variant="h6">
        {props.value}
      </Typography>
    </Box>
  );
}

function statusColor(state: ImportQualityPanelProps["state"]) {
  if (state === "ready") {
    return "success";
  }
  if (state === "failed") {
    return "error";
  }
  if (state === "discarded") {
    return "warning";
  }
  return "default";
}
