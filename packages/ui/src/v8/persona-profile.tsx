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
import type { PersonaDocument, PersonaRepositoryCommit } from "@persona-agent/contracts";

export interface PersonaProfilePanelProps {
  status: "empty" | "loading" | "ready" | "failed";
  personaDocument: PersonaDocument | undefined;
  commits: PersonaRepositoryCommit[];
  errorMessage?: string;
}

export function PersonaProfilePanel(props: PersonaProfilePanelProps) {
  return (
    <Paper sx={{ borderRadius: 1, p: 3 }} variant="outlined">
      <Stack spacing={2.5}>
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <Typography component="h2" variant="h6">
            Persona Document
          </Typography>
          <Chip color={statusColor(props.status)} label={props.status} size="small" />
        </Stack>

        {props.status === "loading" ? <LinearProgress aria-label="Persona loading" /> : null}
        {props.status === "empty" ? <Alert severity="info">No persona document is loaded.</Alert> : null}
        {props.status === "failed" ? <Alert severity="error">{props.errorMessage ?? "Persona request failed."}</Alert> : null}

        {props.personaDocument ? (
          <Stack spacing={2}>
            <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, 1fr)" } }}>
              <Metric label="Person" value={props.personaDocument.personId} />
              <Metric label="Commit" value={props.personaDocument.personaCommitId} />
              <Metric label="Number" value={String(props.personaDocument.commitNumber)} />
            </Box>

            <Divider />

            <Typography component="h3" variant="subtitle1">
              Identity Facts
            </Typography>
            {props.personaDocument.coreProfile.identityFacts.length ? (
              <Stack spacing={1}>
                {props.personaDocument.coreProfile.identityFacts.map((fact, index) => (
                  <Box key={`${fact.statement}-${index}`} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1.5 }}>
                    <Typography>{fact.statement}</Typography>
                    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 1 }}>
                      {fact.assertionEvidenceRefIds.map((evidenceRefId) => (
                        <Chip key={evidenceRefId} label={evidenceRefId} size="small" />
                      ))}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            ) : (
              <Alert severity="info">No identity facts are present in this document.</Alert>
            )}
          </Stack>
        ) : null}

        {props.commits.length ? (
          <Table aria-label="Persona version history" size="small">
            <TableHead>
              <TableRow>
                <TableCell>Number</TableCell>
                <TableCell>Commit</TableCell>
                <TableCell>Trigger</TableCell>
                <TableCell>Created</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {props.commits.map((commit) => (
                <TableRow key={commit.id}>
                  <TableCell>{commit.commitNumber}</TableCell>
                  <TableCell>{commit.id}</TableCell>
                  <TableCell>{commit.trigger}</TableCell>
                  <TableCell>{commit.createdAt}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Stack>
    </Paper>
  );
}

function Metric(props: { label: string; value: string }) {
  return (
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1.5 }}>
      <Typography color="text.secondary" variant="caption">
        {props.label}
      </Typography>
      <Typography sx={{ overflowWrap: "anywhere" }} variant="body2">
        {props.value}
      </Typography>
    </Box>
  );
}

function statusColor(status: PersonaProfilePanelProps["status"]) {
  if (status === "ready") {
    return "success";
  }
  if (status === "failed") {
    return "error";
  }
  return "default";
}
