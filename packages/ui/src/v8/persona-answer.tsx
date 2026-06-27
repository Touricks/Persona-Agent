"use client";

import { Alert, Box, Chip, Divider, Paper, Stack, Typography } from "@mui/material";
import type { AnswerTrace, PersonaAnswer } from "@persona-agent/contracts";

export interface PersonaAnswerPanelProps {
  status: "empty" | "loading" | "ready" | "failed";
  answer: PersonaAnswer | undefined;
  trace: AnswerTrace | undefined;
  errorMessage?: string;
}

export function PersonaAnswerPanel(props: PersonaAnswerPanelProps) {
  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2.5}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography component="h2" variant="h6">
            Answer Trace
          </Typography>
          <Chip color={props.status === "ready" ? "success" : props.status === "failed" ? "error" : "default"} label={props.status} />
        </Stack>

        {props.status === "empty" ? <Alert severity="info">No persona answer has been generated.</Alert> : null}
        {props.status === "failed" ? <Alert severity="error">{props.errorMessage ?? "Answer request failed."}</Alert> : null}

        {props.answer ? (
          <Stack spacing={2}>
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
              <Chip label={props.answer.mode} />
              <Chip label={props.answer.personaCommitId} />
              <Chip label={props.answer.traceId} />
            </Stack>
            <Typography>{props.answer.answer}</Typography>
          </Stack>
        ) : null}

        {props.trace ? (
          <>
            <Divider />
            <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
              <Metric label="Patterns" values={props.trace.retrievedPatternIds} />
              <Metric label="Evidence refs" values={props.trace.retrievedEvidenceRefIds} />
              <Metric label="Evidence gaps" values={props.trace.evidenceGapIds} />
            </Box>
            <Stack spacing={1}>
              {props.trace.boundaryNotes.map((note) => (
                <Alert key={note} severity="info">
                  {note}
                </Alert>
              ))}
            </Stack>
          </>
        ) : null}
      </Stack>
    </Paper>
  );
}

function Metric(props: { label: string; values: string[] }) {
  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1.5 }}>
      <Typography color="text.secondary" variant="caption">
        {props.label}
      </Typography>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75, mt: 1 }}>
        {props.values.map((value) => (
          <Chip key={value} label={value} size="small" />
        ))}
        {!props.values.length ? <Chip label="none" size="small" /> : null}
      </Stack>
    </Box>
  );
}
