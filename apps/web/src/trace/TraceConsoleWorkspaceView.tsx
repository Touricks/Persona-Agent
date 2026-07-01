// Client-rendered Trace Console workspace view for persisted read models.

"use client";

import WarningAmberIcon from "@mui/icons-material/WarningAmber";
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
import type { TraceConsoleOverviewResponse } from "@persona-memory/contracts";

import { AppShell } from "../shell/AppShell";
import type { TraceConsoleOverviewState, TraceConsoleUnavailableState } from "./trace-console-client";

interface TraceConsoleWorkspaceViewProps {
  workspaceId: string;
  state: TraceConsoleOverviewState;
}

interface MetricCardProps {
  label: string;
  value: number;
  detail: string;
}

// Renders a workspace-scoped Trace Console view.
export function TraceConsoleWorkspaceView({ workspaceId, state }: TraceConsoleWorkspaceViewProps): ReactNode {
  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <Stack spacing={3}>
        <Stack spacing={0.75}>
          <Typography component="h2" variant="h1">
            Trace Console
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>
            Workspace {workspaceId}
          </Typography>
        </Stack>

        {state.status === "ready" ? renderReadyTraceConsole(dataWithWorkspace(state.data, workspaceId)) : renderUnavailableTraceConsole(state)}
      </Stack>
    </AppShell>
  );
}

// Renders the data-backed Trace Console overview.
function renderReadyTraceConsole({ data, workspaceId }: { data: TraceConsoleOverviewResponse; workspaceId: string }): ReactNode {
  const metrics = [
    { label: "Imports", value: data.imports.length, detail: "persisted sources" },
    { label: "Profile Builds", value: data.profileBuilds.length, detail: "run records" },
    { label: "Persona Chat", value: data.chatSessions.length, detail: "sessions" },
    { label: "Issues", value: data.issues.length, detail: "trace findings" }
  ];

  return (
    <>
      <Grid container spacing={2}>
        {metrics.map((metric) => (
          <Grid key={metric.label} size={{ xs: 12, sm: 6, lg: 3 }}>
            <MetricCard label={metric.label} value={metric.value} detail={metric.detail} />
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderImportSection(data)}
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderProfileBuildSection(data)}
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderChatSection(data, workspaceId)}
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderQueueSection(data)}
        </Grid>
      </Grid>

      {renderIssueSection(data)}
    </>
  );
}

// Renders an unavailable-state panel when the API cannot supply trace data.
function renderUnavailableTraceConsole(state: TraceConsoleUnavailableState): ReactNode {
  return (
    <Alert severity="warning" icon={<WarningAmberIcon fontSize="inherit" />}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>Trace data unavailable</Typography>
        <Typography>{state.message}</Typography>
        {state.statusCode === undefined ? null : <Typography>Status {state.statusCode}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders one compact metric card.
function MetricCard({ label, value, detail }: MetricCardProps): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={0.8}>
          <Typography component="h3" variant="h3">
            {label}
          </Typography>
          <Typography sx={{ fontSize: "2rem", fontWeight: 900, lineHeight: 1 }}>{value}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{detail}</Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders source import rows from persisted Trace Console data.
function renderImportSection(data: TraceConsoleOverviewResponse): ReactNode {
  return (
    <TraceSection title="Imports" emptyLabel="No imports recorded">
      {data.imports.map((item) => (
        <ListItem key={item.sourceDocumentId} divider>
          <ListItemText
            primary={item.sourceKind}
            secondary={`${item.parseStatus} / ${item.lifecycleStatus} / ${item.canonicalMessageCount} messages`}
          />
          <Chip label={`${item.speakerCount} speakers`} size="small" />
        </ListItem>
      ))}
    </TraceSection>
  );
}

// Renders profile build summary rows from persisted Trace Console data.
function renderProfileBuildSection(data: TraceConsoleOverviewResponse): ReactNode {
  return (
    <TraceSection title="Profile Builds" emptyLabel="No profile builds recorded">
      {data.profileBuilds.map((item) => (
        <ListItem key={item.profileBuildRunId} divider>
          <ListItemText
            primary={shortId(item.profileBuildRunId)}
            secondary={`${item.stepCount} steps / ${item.workflowToolCallCount} tools / ${item.providerTraceCount} provider traces`}
          />
          <Chip label={item.status} size="small" />
        </ListItem>
      ))}
    </TraceSection>
  );
}

// Renders Persona Chat trace summary rows.
function renderChatSection(data: TraceConsoleOverviewResponse, workspaceId: string): ReactNode {
  return (
    <TraceSection title="Persona Chat" emptyLabel="No chat sessions recorded">
      {data.chatSessions.map((item) => (
        <ListItem key={item.sessionId} divider>
          <ListItemText
            primary={shortId(item.sessionId)}
            secondary={`${item.messageCount} messages / ${item.toolCallCount} tools / updated ${formatDate(item.updatedAt)}`}
          />
          <Chip label={`${item.traceCount} traces`} size="small" />
          <Button
            LinkComponent={Link}
            href={`/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(item.sessionId)}`}
            size="small"
            sx={{ ml: 1 }}
            variant="outlined"
          >
            Open Detail
          </Button>
        </ListItem>
      ))}
    </TraceSection>
  );
}

// Renders queue and worker summary rows from persisted state.
function renderQueueSection(data: TraceConsoleOverviewResponse): ReactNode {
  return (
    <TraceSection title="Queues" emptyLabel="No queue or worker rows recorded">
      {data.queueOutbox.map((item) => (
        <ListItem key={item.outboxId} divider>
          <ListItemText primary={item.jobName} secondary={`${item.queueName} / ${formatDate(item.createdAt)}`} />
          <Chip label={item.status} size="small" />
        </ListItem>
      ))}
      {data.workerRuns.map((item) => (
        <ListItem key={item.workerRunId} divider>
          <ListItemText primary={item.workerName} secondary={`${item.queueName} / attempt ${item.attemptNumber}`} />
          <Chip label={item.status} size="small" />
        </ListItem>
      ))}
    </TraceSection>
  );
}

// Renders TraceIssue rows from persisted issue records.
function renderIssueSection(data: TraceConsoleOverviewResponse): ReactNode {
  return (
    <TraceSection title="Issues" emptyLabel="No trace issues recorded">
      {data.issues.map((item) => (
        <ListItem key={item.id} divider>
          <ListItemText primary={item.issueCode} secondary={`${item.traceScope} / ${shortId(item.scopeId)} / ${item.message}`} />
          <Chip label={item.severity} size="small" />
        </ListItem>
      ))}
    </TraceSection>
  );
}

interface TraceSectionProps {
  title: string;
  emptyLabel: string;
  children: ReactNode;
}

// Renders a reusable read-only Trace Console section.
function TraceSection({ title, emptyLabel, children }: TraceSectionProps): ReactNode {
  const hasChildren = hasRenderableChildren(children);

  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", justifyContent: "space-between" }}>
            <Typography component="h3" variant="h3">
              {title}
            </Typography>
          </Box>
          <Divider />
          {hasChildren ? (
            <List disablePadding>{children}</List>
          ) : (
            <Typography sx={{ color: "text.secondary" }}>{emptyLabel}</Typography>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Detects whether a ReactNode tree has visible row content.
function hasRenderableChildren(children: ReactNode): boolean {
  if (Array.isArray(children)) {
    return children.some((child) => hasRenderableChildren(child));
  }

  return children !== null && children !== undefined && children !== false;
}

// Formats an ISO timestamp for dense trace lists.
function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

// Shortens stable ids without hiding their identity entirely.
function shortId(value: string): string {
  return value.length > 14 ? `${value.slice(0, 10)}...` : value;
}

// Carries workspace id alongside overview data for link rendering.
function dataWithWorkspace(data: TraceConsoleOverviewResponse, workspaceId: string): { data: TraceConsoleOverviewResponse; workspaceId: string } {
  return { data, workspaceId };
}
