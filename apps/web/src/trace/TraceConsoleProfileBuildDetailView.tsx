// Client-rendered read-only Profile Build Trace Console detail view.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import type {
  TraceConsoleProfileBuildDomainProgress,
  TraceConsoleProfileBuildExplainabilityResponse,
  TraceConsoleProfileBuildStepView
} from "@persona-memory/contracts";

import { AppShell } from "../shell/AppShell";
import type { TraceConsoleProfileBuildDetailState, TraceConsoleUnavailableState } from "./trace-console-client";

interface TraceConsoleProfileBuildDetailViewProps {
  profileBuildRunId: string;
  state: TraceConsoleProfileBuildDetailState;
  workspaceId: string;
}

// Renders the Profile Build Trace Console route.
export function TraceConsoleProfileBuildDetailView({
  profileBuildRunId,
  state,
  workspaceId
}: TraceConsoleProfileBuildDetailViewProps): ReactNode {
  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.75}>
            <Typography component="h2" variant="h1">
              Profile Build Trace
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 820 }}>
              Read-only workflow audit for extraction, verification, merge, version save, retention, and head movement.
            </Typography>
          </Stack>
          <Button
            LinkComponent={Link}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
            startIcon={<ArrowBackIcon />}
            sx={{ alignSelf: "flex-start" }}
            variant="outlined"
          >
            Back to Trace
          </Button>
        </Box>

        {state.status === "ready"
          ? renderReadyProfileBuildTrace(state.data)
          : renderUnavailableProfileBuildTrace(state, profileBuildRunId)}
      </Stack>
    </AppShell>
  );
}

// Renders a typed unavailable state for Profile Build trace detail.
function renderUnavailableProfileBuildTrace(state: TraceConsoleUnavailableState, profileBuildRunId: string): ReactNode {
  return (
    <Alert severity="warning">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>Profile Build trace unavailable</Typography>
        <Typography>{state.message}</Typography>
        <Typography sx={{ color: "text.secondary" }}>Run {shortId(profileBuildRunId)}</Typography>
        {state.statusCode === undefined ? null : <Typography>Status {state.statusCode}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders the loaded Profile Build trace detail response.
function renderReadyProfileBuildTrace(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Stack spacing={2}>
      {renderRunSummary(detail)}
      {renderStepTimeline(detail.stepViews)}
      {renderDomainProgress(detail.domainProgress)}
      {renderCandidateSummary(detail)}
      {renderProviderToolSummary(detail)}
      {renderMergeVersionHead(detail)}
      {renderIssuesAndWarnings(detail)}
    </Stack>
  );
}

// Renders run-level status and scope counts.
function renderRunSummary(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Typography component="h3" variant="h3">
              Run summary
            </Typography>
            <Chip color={profileBuildTone(detail.run.status)} label={detail.run.status} size="small" />
          </Box>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            <Chip label={`run ${shortId(detail.run.id)}`} size="small" />
            <Chip label={`${detail.run.sourceDocumentIds.length} sources`} size="small" />
            <Chip label={`${detail.run.targetRoleIds.length} targets`} size="small" />
            <Chip label={`${detail.run.contextRoleIds.length} context roles`} size="small" />
            <Chip label={`updated ${formatDate(detail.run.updatedAt)}`} size="small" />
          </Box>
          <Typography sx={{ color: "text.secondary" }}>
            Product truth comes from persisted Profile Build run, step, tool, provider, version, head movement, and retention rows.
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders logical build steps derived from persisted step rows.
function renderStepTimeline(steps: TraceConsoleProfileBuildStepView[]): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Run steps
          </Typography>
          <Stack divider={<Divider flexItem />} spacing={1.25}>
            {steps.map((step) => (
              <Stack key={step.stepName} spacing={0.75}>
                <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
                  <Stack spacing={0.25}>
                    <Typography sx={{ fontWeight: 900 }}>{step.label}</Typography>
                    <Typography sx={{ color: "text.secondary" }}>{step.description}</Typography>
                  </Stack>
                  <Chip color={stepTone(step.status)} label={step.status} size="small" />
                </Box>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                  <Chip label={step.hasPersistedRow ? "persisted row" : "not persisted"} size="small" />
                  {step.startedAt === undefined ? null : <Chip label={`started ${formatDate(step.startedAt)}`} size="small" />}
                  {step.finishedAt === undefined ? null : <Chip label={`finished ${formatDate(step.finishedAt)}`} size="small" />}
                  <Chip label={`${Object.keys(step.outputSummary).length} output fields`} size="small" />
                </Box>
                {step.errorSummary === undefined ? null : <Alert severity="warning">Redacted error: {summaryFieldCount(step.errorSummary)} fields recorded.</Alert>}
              </Stack>
            ))}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders five-domain candidate progress without raw source text.
function renderDomainProgress(domainProgress: TraceConsoleProfileBuildDomainProgress[]): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Five-domain progress
          </Typography>
          <Grid container spacing={1.25}>
            {domainProgress.map((domain) => (
              <Grid key={domain.section} size={{ xs: 12, sm: 6, lg: 4 }}>
                <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, height: "100%", p: 1.25 }}>
                  <Stack spacing={0.9}>
                    <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
                      <Typography sx={{ fontWeight: 900 }}>{domain.label}</Typography>
                      <Chip label={domain.status} size="small" />
                    </Box>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                      <Chip label={`${domain.candidateCount} candidates`} size="small" />
                      <Chip color="success" label={`${domain.verifiedCount} verified`} size="small" />
                      <Chip color={domain.rejectedCount > 0 ? "warning" : "default"} label={`${domain.rejectedCount} rejected`} size="small" />
                    </Box>
                  </Stack>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders aggregate candidate verification and rejection summaries.
function renderCandidateSummary(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.candidateDetail.summaries.length === 0) {
    return <Alert severity="info">No candidate verification summaries have been recorded.</Alert>;
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Candidate and rejection summary
          </Typography>
          <Grid container spacing={1.25}>
            {detail.candidateDetail.summaries.map((summary) => (
              <Grid key={`${summary.targetRoleId ?? "unassigned"}:${summary.section}`} size={{ xs: 12, md: 6 }}>
                <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, height: "100%", p: 1.25 }}>
                  <Stack spacing={0.9}>
                    <Typography sx={{ fontWeight: 900 }}>{profileDomainDisplayLabel(summary.section)}</Typography>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                      <Chip label={`${summary.totalCount} candidates`} size="small" />
                      <Chip color="success" label={`${summary.acceptedCount} accepted`} size="small" />
                      <Chip color={summary.rejectedCount > 0 ? "warning" : "default"} label={`${summary.rejectedCount} rejected`} size="small" />
                    </Box>
                    {summary.rejectionReasons.length === 0 ? null : (
                      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                        {summary.rejectionReasons.map((reason) => (
                          <Chip key={reason.reason} label={`${reason.reason}: ${reason.count}`} size="small" />
                        ))}
                      </Box>
                    )}
                  </Stack>
                </Box>
              </Grid>
            ))}
          </Grid>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders provider and workflow toolcall summaries without raw provider payloads.
function renderProviderToolSummary(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  const providerCounts = {
    parsed: detail.providerTraces.filter((trace) => trace.parseStatus === "parsed").length,
    rejected: detail.providerTraces.filter((trace) => trace.parseStatus === "rejected").length,
    failed: detail.providerTraces.filter((trace) => trace.parseStatus === "failed").length
  };

  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Provider/tool calls
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            <Chip label={`${detail.workflowToolCalls.length} workflow tools`} size="small" />
            <Chip label={`${detail.providerTraces.length} provider traces`} size="small" />
            <Chip color="success" label={`${providerCounts.parsed} parsed`} size="small" />
            <Chip color={providerCounts.rejected > 0 ? "warning" : "default"} label={`${providerCounts.rejected} rejected`} size="small" />
            <Chip color={providerCounts.failed > 0 ? "error" : "default"} label={`${providerCounts.failed} failed`} size="small" />
          </Box>
          {detail.workflowToolCalls.length === 0 ? (
            <Alert severity="info">No workflow tool calls have been recorded.</Alert>
          ) : (
            <List dense disablePadding>
              {detail.workflowToolCalls.map((toolCall) => (
                <ListItem key={toolCall.id} disableGutters>
                  <ListItemText
                    primary={toolCall.toolName}
                    secondary={`${toolCall.toolKind} / ${toolCall.status} / idempotency ${toolCall.idempotencyKey}`}
                    slotProps={{ secondary: { sx: { overflowWrap: "anywhere" } } }}
                  />
                </ListItem>
              ))}
            </List>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders merge, version save, head movement, and retention outcomes.
function renderMergeVersionHead(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Merge/version/head
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            <Chip label={`${summaryFieldCount(detail.mergeSummary)} merge fields`} size="small" />
            <Chip label={`${detail.versionCommits.length} version commits`} size="small" />
            <Chip label={`${detail.headMovements.length} head movements`} size="small" />
          </Box>
          {detail.versionCommits.length === 0 ? (
            <Alert severity="info">No Persona version commit was saved for this run.</Alert>
          ) : (
            <List dense disablePadding>
              {detail.versionCommits.map((commit) => (
                <ListItem key={commit.id} disableGutters>
                  <ListItemText primary={`version #${commit.commitNumber}`} secondary={`${commit.trigger} / ${formatDate(commit.createdAt)}`} />
                </ListItem>
              ))}
            </List>
          )}
          {detail.headMovements.length === 0 ? null : (
            <List dense disablePadding>
              {detail.headMovements.map((movement) => (
                <ListItem key={movement.id} disableGutters>
                  <ListItemText primary={movement.reason} secondary={`${movement.requestedBy} / ${formatDate(movement.createdAt)}`} />
                </ListItem>
              ))}
            </List>
          )}
          {detail.retentionResult === undefined ? (
            <Alert severity="info">No retention cleanup result has been recorded.</Alert>
          ) : (
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
              <Chip
                label={`${detail.retentionResult.discardedSourceDocumentIds.length} source${detail.retentionResult.discardedSourceDocumentIds.length === 1 ? "" : "s"} discarded`}
                size="small"
              />
              <Chip label={`${detail.retentionResult.redactedCanonicalMessageCount} canonical messages redacted`} size="small" />
            </Box>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders investigation-only issues and redacted warnings.
function renderIssuesAndWarnings(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.issues.length === 0 && detail.run.warnings.length === 0) {
    return null;
  }

  return (
    <Stack spacing={1.25}>
      {detail.issues.length === 0 ? null : (
        <Alert severity="warning">
          <Typography component="p" sx={{ fontWeight: 800 }}>
            Trace issues
          </Typography>
          {detail.issues.map((issue) => (
            <Typography key={issue.id} component="p">
              {issue.issueCode}: {issue.message}
            </Typography>
          ))}
        </Alert>
      )}
      {detail.run.warnings.length === 0 ? null : (
        <Alert severity="warning">
          <Typography component="p" sx={{ fontWeight: 800 }}>
            Redacted warnings
          </Typography>
          {detail.run.warnings.map((warning) => (
            <Typography key={warning} component="p">
              {warning}
            </Typography>
          ))}
        </Alert>
      )}
    </Stack>
  );
}

// Maps Profile Build run status to a MUI chip color.
function profileBuildTone(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]): "default" | "error" | "info" | "success" | "warning" {
  if (status === "completed") {
    return "success";
  }
  if (status === "failed" || status === "cancelled") {
    return "error";
  }
  if (status === "running") {
    return "warning";
  }

  return "info";
}

// Maps Profile Build step status to a MUI chip color.
function stepTone(status: TraceConsoleProfileBuildStepView["status"]): "default" | "error" | "success" | "warning" {
  if (status === "succeeded") {
    return "success";
  }
  if (status === "failed" || status === "rejected") {
    return "error";
  }
  if (status === "running" || status === "queued") {
    return "warning";
  }

  return "default";
}

// Returns a compact field count for redacted summary objects.
function summaryFieldCount(value: Record<string, unknown>): number {
  return Object.keys(value).length;
}

// Formats profile domain enums as user-facing labels.
function profileDomainDisplayLabel(section: TraceConsoleProfileBuildDomainProgress["section"]): string {
  const labels: Record<TraceConsoleProfileBuildDomainProgress["section"], string> = {
    role_profile: "Role & Identity",
    dialogue_style: "Dialogue Style",
    decision_action: "Decision / Action",
    relationship_memory: "Relationships",
    topic_memory: "Topics"
  };

  return labels[section];
}

// Formats an ISO timestamp for trace rows.
function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

// Shortens stable ids for secondary metadata chips.
function shortId(value: string): string {
  return value.length > 14 ? `${value.slice(0, 10)}...` : value;
}
