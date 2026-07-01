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
  Drawer,
  Grid,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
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

type TraceCategory =
  | "import"
  | "binding"
  | "role_classification"
  | "profile_build"
  | "provider_tool_calls"
  | "merge_version_head"
  | "chat"
  | "queue_worker"
  | "issues";

type TraceCategoryFilter = "all" | TraceCategory;

interface TraceCategoryOption {
  key: TraceCategory;
  label: string;
}

interface TraceEvent {
  category: TraceCategory;
  chips: Array<{ label: string; tone?: "default" | "error" | "info" | "success" | "warning" }>;
  detailRows: Array<{ label: string; value: string }>;
  href?: string;
  id: string;
  linkLabel?: string;
  occurredAt: string;
  subtitle: string;
  title: string;
  tone: "default" | "error" | "info" | "success" | "warning";
}

const traceCategoryOptions: TraceCategoryOption[] = [
  { key: "import", label: "Import" },
  { key: "binding", label: "Binding" },
  { key: "role_classification", label: "Role classification" },
  { key: "profile_build", label: "Profile build" },
  { key: "provider_tool_calls", label: "Provider/tool calls" },
  { key: "merge_version_head", label: "Merge/version/head" },
  { key: "chat", label: "Chat" },
  { key: "queue_worker", label: "Queue/worker" },
  { key: "issues", label: "Issues" }
];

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
            Read-only audit timeline for the selected workspace.
          </Typography>
        </Stack>

        {state.status === "ready" ? <ReadyTraceConsole data={state.data} workspaceId={workspaceId} /> : renderUnavailableTraceConsole(state)}
      </Stack>
    </AppShell>
  );
}

// Renders the data-backed Trace Console overview.
function ReadyTraceConsole({ data, workspaceId }: { data: TraceConsoleOverviewResponse; workspaceId: string }): ReactNode {
  const events = useMemo(() => buildTraceEvents(data, workspaceId), [data, workspaceId]);
  const [categoryFilter, setCategoryFilter] = useState<TraceCategoryFilter>("all");
  const [selectedEvent, setSelectedEvent] = useState<TraceEvent | undefined>();
  const visibleEvents = events.filter((event) => categoryFilter === "all" || event.category === categoryFilter);
  const metrics = [
    { label: "Events", value: events.length, detail: "persisted trace facts" },
    { label: "Profile Builds", value: data.profileBuilds.length, detail: "run records" },
    { label: "Tool/Provider", value: sumToolProviderEvents(data), detail: "redacted calls" },
    { label: "Issues", value: data.issues.length, detail: "investigation only" }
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

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Box sx={{ alignItems: "flex-start", display: "flex", flexDirection: { xs: "column", lg: "row" }, gap: 1.5, justifyContent: "space-between" }}>
              <Stack spacing={0.5}>
                <Typography component="h3" variant="h3">
                  Observatory event timeline
                </Typography>
                <Typography sx={{ color: "text.secondary" }}>
                  Read-only detail drawer opens from timeline rows; links stay on workspace-scoped trace routes.
                </Typography>
              </Stack>
              <Chip color="info" label="read-only" size="small" />
            </Box>

            <TraceCategoryFilters categoryFilter={categoryFilter} events={events} onChange={setCategoryFilter} />
            <Divider />
            <TraceEventTimeline events={visibleEvents} onSelect={setSelectedEvent} />
          </Stack>
        </CardContent>
      </Card>

      <TraceEventDetailDrawer event={selectedEvent} onClose={() => setSelectedEvent(undefined)} />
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

// Renders the category toggle buttons for timeline filtering.
function TraceCategoryFilters({
  categoryFilter,
  events,
  onChange
}: {
  categoryFilter: TraceCategoryFilter;
  events: TraceEvent[];
  onChange(nextFilter: TraceCategoryFilter): void;
}): ReactNode {
  const counts = countEventsByCategory(events);

  return (
    <Box sx={{ overflowX: "auto", pb: 0.5 }}>
      <ToggleButtonGroup
        aria-label="Trace event category filters"
        exclusive
        onChange={(_event, nextFilter: TraceCategoryFilter | null) => {
          if (nextFilter !== null) {
            onChange(nextFilter);
          }
        }}
        size="small"
        value={categoryFilter}
      >
        <ToggleButton aria-label="All trace events" value="all">
          All {events.length}
        </ToggleButton>
        {traceCategoryOptions.map((option) => (
          <ToggleButton key={option.key} aria-label={`${option.label} trace events`} value={option.key}>
            {option.label} {counts.get(option.key) ?? 0}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}

// Renders the accessible Observatory timeline using MUI list controls.
function TraceEventTimeline({ events, onSelect }: { events: TraceEvent[]; onSelect(event: TraceEvent): void }): ReactNode {
  if (events.length === 0) {
    return <Alert severity="info">No trace events recorded for this category.</Alert>;
  }

  return (
    <List disablePadding sx={{ display: "grid", gap: 1.25 }}>
      {events.map((event) => (
        <TraceEventTimelineItem key={event.id} event={event} onSelect={onSelect} />
      ))}
    </List>
  );
}

// Renders one read-only timeline item with optional detail-route navigation.
function TraceEventTimelineItem({ event, onSelect }: { event: TraceEvent; onSelect(event: TraceEvent): void }): ReactNode {
  return (
    <ListItem
      disablePadding
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        overflow: "hidden"
      }}
    >
      <ListItemButton alignItems="flex-start" onClick={() => onSelect(event)} sx={{ gap: 1.25 }}>
        <Box
          aria-hidden="true"
          sx={{
            bgcolor: chipColor(event.tone),
            borderRadius: "999px",
            flex: "0 0 auto",
            height: 12,
            mt: 1,
            width: 12
          }}
        />
        <ListItemText
          primary={
            <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1 }}>
              <Typography sx={{ fontWeight: 900, overflowWrap: "anywhere" }}>{event.title}</Typography>
              <Chip color={event.tone} label={categoryLabel(event.category)} size="small" />
            </Box>
          }
          secondary={
            <Stack spacing={0.75} sx={{ pt: 0.75 }}>
              <Typography component="span" sx={{ color: "text.secondary" }}>
                {event.subtitle}
              </Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Chip label={formatDate(event.occurredAt)} size="small" />
                {event.chips.map((chip) => (
                  <Chip key={`${event.id}:${chip.label}`} color={chip.tone ?? "default"} label={chip.label} size="small" />
                ))}
              </Box>
            </Stack>
          }
          slotProps={{ secondary: { component: "div" } }}
        />
        {event.href === undefined ? null : (
          <Button
            LinkComponent={Link}
            href={event.href}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
            }}
            size="small"
            sx={{ alignSelf: "center", flex: "0 0 auto" }}
            variant="outlined"
          >
            {event.linkLabel}
          </Button>
        )}
      </ListItemButton>
    </ListItem>
  );
}

// Renders the read-only side sheet for one selected timeline event.
function TraceEventDetailDrawer({ event, onClose }: { event: TraceEvent | undefined; onClose(): void }): ReactNode {
  return (
    <Drawer anchor="right" aria-label="Read-only detail drawer" onClose={onClose} open={event !== undefined}>
      <Box sx={{ maxWidth: "100vw", p: 2.5, width: { xs: 360, sm: 440 } }}>
        {event === undefined ? null : (
          <Stack spacing={2}>
            <Stack spacing={0.5}>
              <Typography component="h3" variant="h3">
                Read-only detail drawer
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>{categoryLabel(event.category)}</Typography>
            </Stack>
            <Divider />
            <Stack spacing={0.8}>
              <Typography sx={{ fontWeight: 900 }}>{event.title}</Typography>
              <Typography sx={{ color: "text.secondary" }}>{event.subtitle}</Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Chip color={event.tone} label={categoryLabel(event.category)} size="small" />
                {event.chips.map((chip) => (
                  <Chip key={chip.label} color={chip.tone ?? "default"} label={chip.label} size="small" />
                ))}
              </Box>
            </Stack>
            <List dense disablePadding>
              {event.detailRows.map((row) => (
                <ListItem key={row.label} disableGutters>
                  <ListItemText
                    primary={row.label}
                    secondary={row.value}
                    slotProps={{ secondary: { sx: { overflowWrap: "anywhere" } } }}
                  />
                </ListItem>
              ))}
            </List>
            {event.href === undefined ? null : (
              <Button LinkComponent={Link} href={event.href} variant="outlined">
                {event.linkLabel}
              </Button>
            )}
          </Stack>
        )}
      </Box>
    </Drawer>
  );
}

// Builds a chronological event list from persisted Trace Console overview rows.
function buildTraceEvents(data: TraceConsoleOverviewResponse, workspaceId: string): TraceEvent[] {
  const events: TraceEvent[] = [];

  data.imports.forEach((item) => {
    events.push(importEvent(item));
    if (item.speakerCount > 0) {
      events.push(bindingEvent(item));
    }
  });
  data.profileBuilds.forEach((item) => {
    events.push(roleClassificationEvent(item));
    events.push(profileBuildEvent(item, workspaceId));
    if (item.workflowToolCallCount > 0 || item.providerTraceCount > 0) {
      events.push(providerToolEvent(item, workspaceId));
    }
    if (item.status === "completed" || item.status === "completed_no_delta") {
      events.push(mergeVersionHeadEvent(item, workspaceId));
    }
  });
  data.chatSessions.forEach((item) => {
    events.push(chatEvent(item, workspaceId));
  });
  data.queueOutbox.forEach((item) => {
    events.push(queueOutboxEvent(item));
  });
  data.workerRuns.forEach((item) => {
    events.push(workerRunEvent(item));
  });
  data.issues.forEach((item) => {
    events.push(issueEvent(item, workspaceId));
  });

  return events.sort((left, right) => new Date(left.occurredAt).getTime() - new Date(right.occurredAt).getTime());
}

// Builds an import timeline event from a persisted source summary.
function importEvent(item: TraceConsoleOverviewResponse["imports"][number]): TraceEvent {
  return {
    id: `import:${item.sourceDocumentId}`,
    category: "import",
    title: sourceKindLabel(item.sourceKind),
    subtitle: `${item.canonicalMessageCount} canonical messages recorded from persisted source metadata.`,
    occurredAt: item.createdAt,
    tone: item.parseStatus === "failed" ? "error" : item.parseStatus === "warning" ? "warning" : "success",
    chips: [
      { label: item.parseStatus, tone: item.parseStatus === "failed" ? "error" : item.parseStatus === "warning" ? "warning" : "success" },
      { label: item.lifecycleStatus },
      { label: `${item.speakerCount} speakers` }
    ],
    detailRows: [
      { label: "Source", value: shortId(item.sourceDocumentId) },
      { label: "Parse status", value: item.parseStatus },
      { label: "Lifecycle", value: item.lifecycleStatus },
      { label: "Import quality", value: item.importQualityStatus ?? "not recorded" }
    ]
  };
}

// Builds a speaker-binding event from source import counts.
function bindingEvent(item: TraceConsoleOverviewResponse["imports"][number]): TraceEvent {
  return {
    id: `binding:${item.sourceDocumentId}`,
    category: "binding",
    title: "Speaker binding recorded",
    subtitle: `${item.speakerCount} source speakers are available for role binding audit.`,
    occurredAt: item.createdAt,
    tone: "info",
    chips: [{ label: `${item.speakerCount} speakers` }, { label: item.lifecycleStatus }],
    detailRows: [
      { label: "Source", value: shortId(item.sourceDocumentId) },
      { label: "Canonical messages", value: String(item.canonicalMessageCount) }
    ]
  };
}

// Builds a role-classification event from a Profile Build run scope.
function roleClassificationEvent(item: TraceConsoleOverviewResponse["profileBuilds"][number]): TraceEvent {
  return {
    id: `role-classification:${item.profileBuildRunId}`,
    category: "role_classification",
    title: "Target role class entered build scope",
    subtitle: `${item.targetRoleIds.length} target role${item.targetRoleIds.length === 1 ? "" : "s"} recorded by the run scope.`,
    occurredAt: item.createdAt,
    tone: item.targetRoleIds.length > 0 ? "success" : "warning",
    chips: [{ label: `${item.targetRoleIds.length} targets` }, { label: `${item.sourceDocumentIds.length} sources` }],
    detailRows: [
      { label: "Profile Build", value: shortId(item.profileBuildRunId) },
      { label: "Target role count", value: String(item.targetRoleIds.length) },
      { label: "Source count", value: String(item.sourceDocumentIds.length) }
    ]
  };
}

// Builds a Profile Build run event with a detail-page link.
function profileBuildEvent(item: TraceConsoleOverviewResponse["profileBuilds"][number], workspaceId: string): TraceEvent {
  return {
    id: `profile-build:${item.profileBuildRunId}`,
    category: "profile_build",
    title: "Profile Build run",
    subtitle: `${item.stepCount} steps persisted for this workflow run.`,
    occurredAt: item.updatedAt,
    tone: profileBuildTone(item.status),
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.profileBuildRunId)}`,
    linkLabel: "Open profile-build trace",
    chips: [{ label: item.status, tone: profileBuildTone(item.status) }, { label: `${item.stepCount} steps` }],
    detailRows: [
      { label: "Profile Build", value: shortId(item.profileBuildRunId) },
      { label: "Status", value: item.status },
      { label: "Workflow tool calls", value: String(item.workflowToolCallCount) },
      { label: "Provider traces", value: String(item.providerTraceCount) }
    ]
  };
}

// Builds a provider/tool-call event from Profile Build counters.
function providerToolEvent(item: TraceConsoleOverviewResponse["profileBuilds"][number], workspaceId: string): TraceEvent {
  return {
    id: `provider-tool:${item.profileBuildRunId}`,
    category: "provider_tool_calls",
    title: "Provider/tool calls redacted summary",
    subtitle: `${item.workflowToolCallCount} workflow tools and ${item.providerTraceCount} provider traces recorded.`,
    occurredAt: item.updatedAt,
    tone: "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.profileBuildRunId)}`,
    linkLabel: "Open profile-build trace",
    chips: [{ label: `${item.workflowToolCallCount} tools` }, { label: `${item.providerTraceCount} providers` }],
    detailRows: [
      { label: "Profile Build", value: shortId(item.profileBuildRunId) },
      { label: "Workflow tool calls", value: String(item.workflowToolCallCount) },
      { label: "Provider traces", value: String(item.providerTraceCount) }
    ]
  };
}

// Builds a merge/version/head event from completed build state.
function mergeVersionHeadEvent(item: TraceConsoleOverviewResponse["profileBuilds"][number], workspaceId: string): TraceEvent {
  return {
    id: `merge-version-head:${item.profileBuildRunId}`,
    category: "merge_version_head",
    title: "Merge/version/head state finalized",
    subtitle: `Run finished as ${item.status}; open detail for merge, version, retention, and head movement rows.`,
    occurredAt: item.updatedAt,
    tone: item.status === "completed" ? "success" : "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.profileBuildRunId)}`,
    linkLabel: "Open profile-build trace",
    chips: [{ label: item.status, tone: item.status === "completed" ? "success" : "info" }],
    detailRows: [
      { label: "Profile Build", value: shortId(item.profileBuildRunId) },
      { label: "Updated", value: formatDate(item.updatedAt) }
    ]
  };
}

// Builds a Persona Chat event with a trace detail link.
function chatEvent(item: TraceConsoleOverviewResponse["chatSessions"][number], workspaceId: string): TraceEvent {
  return {
    id: `chat:${item.sessionId}`,
    category: "chat",
    title: "Persona Chat session",
    subtitle: `${item.messageCount} messages, ${item.toolCallCount} tool calls, and ${item.traceCount} trace rows recorded.`,
    occurredAt: item.updatedAt,
    tone: item.traceCount > 0 ? "success" : "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(item.sessionId)}`,
    linkLabel: "Open chat trace",
    chips: [{ label: item.status }, { label: `${item.traceCount} traces` }],
    detailRows: [
      { label: "Session", value: shortId(item.sessionId) },
      { label: "Target role", value: shortId(item.targetRoleId) },
      { label: "Updated", value: formatDate(item.updatedAt) }
    ]
  };
}

// Builds a durable queue outbox event.
function queueOutboxEvent(item: TraceConsoleOverviewResponse["queueOutbox"][number]): TraceEvent {
  return {
    id: `queue:${item.outboxId}`,
    category: "queue_worker",
    title: item.jobName,
    subtitle: `${item.queueName} outbox row with ${item.attemptCount} attempts.`,
    occurredAt: item.createdAt,
    tone: item.status === "sent" ? "success" : item.status === "pending" ? "info" : "warning",
    chips: [{ label: item.status }, { label: item.queueName }],
    detailRows: [
      { label: "Outbox", value: shortId(item.outboxId) },
      { label: "Queue", value: item.queueName },
      { label: "Attempts", value: String(item.attemptCount) }
    ]
  };
}

// Builds a worker runtime event.
function workerRunEvent(item: TraceConsoleOverviewResponse["workerRuns"][number]): TraceEvent {
  return {
    id: `worker:${item.workerRunId}`,
    category: "queue_worker",
    title: item.workerName,
    subtitle: `${item.queueName} worker attempt ${item.attemptNumber}.`,
    occurredAt: item.finishedAt ?? item.startedAt,
    tone: item.status === "succeeded" ? "success" : item.status === "running" ? "warning" : "error",
    chips: [{ label: item.status }, { label: item.queueName }],
    detailRows: [
      { label: "Worker run", value: shortId(item.workerRunId) },
      { label: "Job", value: item.jobId },
      { label: "Started", value: formatDate(item.startedAt) },
      { label: "Finished", value: item.finishedAt === undefined ? "still running" : formatDate(item.finishedAt) }
    ]
  };
}

// Builds an investigation-only TraceIssue event.
function issueEvent(item: TraceConsoleOverviewResponse["issues"][number], workspaceId: string): TraceEvent {
  const href =
    item.traceScope === "chat"
      ? undefined
      : item.traceScope === "profile_build"
        ? `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.scopeId)}`
        : undefined;

  return {
    id: `issue:${item.id}`,
    category: "issues",
    title: item.issueCode,
    subtitle: item.message,
    occurredAt: item.createdAt,
    tone: item.severity,
    ...(href === undefined ? {} : { href, linkLabel: "Open profile-build trace" }),
    chips: [{ label: item.severity, tone: item.severity }, { label: item.traceScope }],
    detailRows: [
      { label: "Issue", value: shortId(item.id) },
      { label: "Scope", value: item.traceScope },
      { label: "Scope id", value: shortId(item.scopeId) },
      { label: "Message", value: item.message }
    ]
  };
}

// Counts visible events by category for filter labels.
function countEventsByCategory(events: TraceEvent[]): Map<TraceCategory, number> {
  const counts = new Map<TraceCategory, number>();
  events.forEach((event) => {
    counts.set(event.category, (counts.get(event.category) ?? 0) + 1);
  });

  return counts;
}

// Sums tool/provider counters from Profile Build overview summaries.
function sumToolProviderEvents(data: TraceConsoleOverviewResponse): number {
  return data.profileBuilds.reduce((total, item) => total + item.workflowToolCallCount + item.providerTraceCount, 0);
}

// Maps internal category keys to filter labels.
function categoryLabel(category: TraceCategory): string {
  return traceCategoryOptions.find((option) => option.key === category)?.label ?? category;
}

// Maps Profile Build status to chip color tone.
function profileBuildTone(status: TraceConsoleOverviewResponse["profileBuilds"][number]["status"]): TraceEvent["tone"] {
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

// Maps a MUI chip tone to a compact event rail color.
function chipColor(tone: TraceEvent["tone"]): string {
  const colors: Record<TraceEvent["tone"], string> = {
    default: "text.disabled",
    error: "error.main",
    info: "info.main",
    success: "success.main",
    warning: "warning.main"
  };

  return colors[tone];
}

// Formats source kind enums as product-facing labels.
function sourceKindLabel(sourceKind: TraceConsoleOverviewResponse["imports"][number]["sourceKind"]): string {
  return sourceKind === "agent_chat_transcript" ? "Agent chat transcript import" : "Conversation source import";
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
