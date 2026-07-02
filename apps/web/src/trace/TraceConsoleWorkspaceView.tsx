// Client-rendered Trace Console workspace view for persisted read models.

"use client";

import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  Alert,
  Box,
  Button,
  Chip,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { TraceConsoleOverviewResponse } from "@persona-memory/contracts";

import { AppShell } from "../shell/AppShell";
import { DraggableDialog } from "../shell/DraggableDialog";
import type { TraceConsoleOverviewState, TraceConsoleUnavailableState } from "./trace-console-client";

interface TraceConsoleWorkspaceViewProps {
  expandListsForServerRender?: boolean;
  workspaceId: string;
  state: TraceConsoleOverviewState;
}

interface MetricStatProps {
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
export function TraceConsoleWorkspaceView({ workspaceId, state, expandListsForServerRender = false }: TraceConsoleWorkspaceViewProps): ReactNode {
  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <Box data-screen-label="Trace Console" sx={{ maxWidth: 1180 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap", mb: 0.75 }}>
          <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
            Trace Console
          </Typography>
          <Chip label="Read-only" size="small" sx={neutralChipSx} />
        </Stack>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.65, mb: 2.25, maxWidth: 680 }}>
          A calm record of what happened to imports, bindings, builds, and chats. This surface reads trace rows and does not edit product data.
        </Typography>

        {state.status === "ready" ? <ReadyTraceConsole data={state.data} expandListsForServerRender={expandListsForServerRender} workspaceId={workspaceId} /> : renderUnavailableTraceConsole(state)}
      </Box>
    </AppShell>
  );
}

// Renders the data-backed Trace Console overview.
function ReadyTraceConsole({ data, workspaceId, expandListsForServerRender = false }: { data: TraceConsoleOverviewResponse; expandListsForServerRender?: boolean; workspaceId: string }): ReactNode {
  const events = useMemo(() => buildTraceEvents(data, workspaceId), [data, workspaceId]);
  const [categoryFilter, setCategoryFilter] = useState<TraceCategoryFilter>("all");
  const [selectedEvent, setSelectedEvent] = useState<TraceEvent | undefined>(events[0]);
  const visibleEvents = events.filter((event) => categoryFilter === "all" || event.category === categoryFilter);
  const latestEvent = events[0];
  const metrics = [
    { label: "imports", value: data.imports.length, detail: "source events" },
    { label: "profile builds", value: data.profileBuilds.length, detail: "run records" },
    { label: "persona versions", value: events.filter((event) => event.category === "merge_version_head").length, detail: "saved or no-delta" },
    { label: "chat traces", value: data.chatSessions.length, detail: "conversations" },
    { label: "warnings", value: data.issues.length, detail: "investigation only" }
  ];

  return (
    <Stack spacing={2.25}>
      <Box sx={summaryStripSx}>
        {metrics.map((metric) => (
          <MetricStat key={metric.label} label={metric.label} value={metric.value} detail={metric.detail} />
        ))}
        <Box sx={{ flex: 1 }} />
        <Typography sx={{ alignSelf: "center", color: "#5a6478", fontSize: "0.74rem", whiteSpace: "nowrap" }}>
          Last updated {latestEvent === undefined ? "-" : formatDate(latestEvent.occurredAt)}
        </Typography>
      </Box>

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "196px minmax(0, 1fr) 340px" } }}>
        <TraceCategoryFilters categoryFilter={categoryFilter} events={events} onChange={setCategoryFilter} />
        <TraceEventTimeline events={visibleEvents} expandListsForServerRender={expandListsForServerRender} onSelect={setSelectedEvent} selectedEventId={selectedEvent?.id} />
        <TraceEventDetailPanel event={selectedEvent} />
      </Box>
    </Stack>
  );
}

// Renders an unavailable-state panel when the API cannot supply trace data.
function renderUnavailableTraceConsole(state: TraceConsoleUnavailableState): ReactNode {
  return (
    <Alert
      icon={<WarningAmberIcon fontSize="inherit" />}
      severity="warning"
      sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}
    >
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>Trace data unavailable</Typography>
        <Typography>{state.message}</Typography>
        {state.statusCode === undefined ? null : <Typography>Status {state.statusCode}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders one compact metric card.
function MetricStat({ label, value, detail }: MetricStatProps): ReactNode {
  return (
    <Box sx={metricCellSx}>
      <Typography component="span" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1rem", fontWeight: 900 }}>
        {value}
      </Typography>
      <Typography component="span" sx={{ color: "#8a93a8", fontSize: "0.7rem", whiteSpace: "nowrap" }}>
        {label}
      </Typography>
      <Typography component="span" sx={{ color: "#5a6478", fontSize: "0.68rem", whiteSpace: "nowrap" }}>
        {detail}
      </Typography>
    </Box>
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
    <Box aria-label="Trace event category filters" sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
      <TraceFilterButton active={categoryFilter === "all"} count={events.length} label="All" onClick={() => onChange("all")} />
      {traceCategoryOptions.map((option) => (
        <TraceFilterButton
          active={categoryFilter === option.key}
          count={counts.get(option.key) ?? 0}
          key={option.key}
          label={option.label}
          onClick={() => onChange(option.key)}
        />
      ))}
    </Box>
  );
}

// Renders one Observatory filter row.
function TraceFilterButton({ active, count, label, onClick }: { active: boolean; count: number; label: string; onClick(): void }): ReactNode {
  return (
    <Box
      aria-pressed={active}
      component="button"
      onClick={onClick}
      sx={{
        alignItems: "center",
        background: active ? "rgba(255, 255, 255, 0.06)" : "transparent",
        border: 0,
        borderRadius: "9px",
        color: active ? "#F5F7FB" : "#AAB2C3",
        cursor: "pointer",
        display: "flex",
        gap: 1,
        p: "8px 10px",
        textAlign: "left",
        width: "100%"
      }}
      type="button"
    >
      <Typography component="span" sx={{ flex: 1, fontSize: "0.78rem", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {label}
      </Typography>
      <Box component="span" sx={filterCountSx}>
        {count}
      </Box>
    </Box>
  );
}

// Renders the accessible Observatory timeline using MUI list controls.
function TraceEventTimeline({
  events,
  onSelect,
  selectedEventId,
  expandListsForServerRender = false
}: {
  events: TraceEvent[];
  expandListsForServerRender?: boolean;
  onSelect(event: TraceEvent): void;
  selectedEventId: string | undefined;
}): ReactNode {
  const [expanded, setExpanded] = useState(expandListsForServerRender);
  const newestEvent = events[0];

  if (newestEvent === undefined) {
    return (
      <Box sx={{ ...glassPanelSx, minHeight: 260 }}>
        <Typography sx={{ color: "text.secondary", textAlign: "center" }}>No trace events recorded for this category.</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ pr: 0.5 }}>
      <Typography component="h2" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.05rem", fontWeight: 900, mb: 1 }}>
        Observatory event timeline
      </Typography>
      <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", mb: 1.5 }}>
        Read-only detail drawer opens from timeline rows; links stay on workspace-scoped trace routes.
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}>
        <Chip label={`${events.length} total`} size="small" sx={{ bgcolor: "rgba(255, 255, 255, 0.06)", color: "text.secondary", fontWeight: 700 }} />
        {events.length <= 1 ? null : (
          <Button onClick={() => setExpanded(true)} size="small" variant="outlined">
            Expand
          </Button>
        )}
      </Stack>
      <TraceEventTimelineItem event={newestEvent} onSelect={onSelect} selected={newestEvent.id === selectedEventId} />
      <DraggableDialog
        disablePortalForServerRender={expandListsForServerRender}
        onClose={() => setExpanded(false)}
        open={expanded}
        title="Observatory event timeline"
      >
        <Box sx={{ pr: 0.5 }}>
          {events.map((event) => (
            <TraceEventTimelineItem
              event={event}
              key={event.id}
              onSelect={(selected) => {
                onSelect(selected);
                setExpanded(false);
              }}
              selected={event.id === selectedEventId}
            />
          ))}
        </Box>
      </DraggableDialog>
    </Box>
  );
}

// Renders one read-only timeline item with optional detail-route navigation.
function TraceEventTimelineItem({ event, onSelect, selected }: { event: TraceEvent; onSelect(event: TraceEvent): void; selected: boolean }): ReactNode {
  return (
    <Box sx={{ borderLeft: "2px solid rgba(255, 255, 255, 0.09)", pb: 1.5, pl: 2.25, position: "relative" }}>
      <Box aria-hidden="true" sx={{ bgcolor: chipColor(event.tone), borderRadius: "999px", height: 10, left: -0.75, position: "absolute", top: 14, width: 10 }} />
      <Box component="button" onClick={() => onSelect(event)} sx={{ ...timelineItemSx, borderColor: selected ? "rgba(103, 232, 249, 0.42)" : eventBorderColor(event.tone) }} type="button">
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, mb: 0.75 }}>
          <Typography component="span" sx={{ color: "#9aa3b5", fontSize: "0.68rem", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase" }}>
            {categoryLabel(event.category)}
          </Typography>
          <Typography component="span" sx={{ color: "#5a6478", fontSize: "0.68rem" }}>
            {formatDate(event.occurredAt)}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <Chip label={event.chips[0]?.label ?? event.tone} size="small" sx={chipSx(event.tone)} />
        </Box>
        <Typography sx={{ color: "#F5F7FB", fontWeight: 900, mb: 0.3, overflowWrap: "anywhere", textAlign: "left" }}>{event.title}</Typography>
        <Typography sx={{ color: "#8a93a8", fontSize: "0.72rem", mb: 0.75, overflow: "hidden", textAlign: "left", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {event.subtitle}
        </Typography>
        <Typography sx={{ color: "#c7cede", fontSize: "0.76rem", lineHeight: 1.55, mb: 1, textAlign: "left" }}>{event.detailRows[0]?.value ?? event.subtitle}</Typography>
        <Typography component="span" sx={{ color: "#67e8f9", fontSize: "0.72rem", fontWeight: 800 }}>
          Expand details →
        </Typography>
        {event.href === undefined ? null : (
          <Button
            LinkComponent={Link}
            href={event.href}
            onClick={(clickEvent) => {
              clickEvent.stopPropagation();
            }}
            size="small"
            sx={{ ml: 1 }}
            variant="outlined"
          >
            {event.linkLabel}
          </Button>
        )}
      </Box>
    </Box>
  );
}

// Renders the read-only side sheet for one selected timeline event.
function TraceEventDetailPanel({ event }: { event: TraceEvent | undefined }): ReactNode {
  return (
    <Box aria-label="Read-only detail drawer" sx={{ ...glassPanelSx, alignSelf: "start", position: { lg: "sticky" }, top: 24 }}>
      <Stack spacing={1.5}>
        <Stack spacing={0.5}>
          <Typography component="h2" sx={panelEyebrowSx}>
            Read-only detail drawer
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
            {event === undefined ? "Select a timeline event to inspect structured trace facts." : categoryLabel(event.category)}
          </Typography>
        </Stack>
        {event === undefined ? (
          <Box sx={emptyPanelSx}>No trace event selected.</Box>
        ) : (
          <>
            <Stack spacing={0.8}>
              <Typography sx={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 900 }}>{event.title}</Typography>
              <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>{event.subtitle}</Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Chip label={categoryLabel(event.category)} size="small" sx={chipSx(event.tone)} />
                {event.chips.map((chip) => (
                  <Chip key={chip.label} label={chip.label} size="small" sx={chipSx(chip.tone ?? "default")} />
                ))}
              </Box>
            </Stack>
            <Stack spacing={1}>
              {event.detailRows.map((row) => (
                <TraceDetailRow key={row.label} label={row.label} value={row.value} />
              ))}
            </Stack>
            {event.href === undefined ? null : (
              <Button LinkComponent={Link} href={event.href} variant="outlined">
                {event.linkLabel}
              </Button>
            )}
          </>
        )}
      </Stack>
    </Box>
  );
}

// Renders one compact detail row in the read-only panel.
function TraceDetailRow({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.07)", pt: 1 }}>
      <Typography sx={{ color: "#8a93a8", fontSize: "0.68rem", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</Typography>
      <Typography sx={{ color: "#c7cede", fontSize: "0.8rem", overflowWrap: "anywhere" }}>{value}</Typography>
    </Box>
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

  return events.sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime());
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
    title: "Persona Chat conversation",
    subtitle: `${item.messageCount} messages, ${item.toolCallCount} tool calls, and ${item.traceCount} trace rows recorded.`,
    occurredAt: item.updatedAt,
    tone: item.traceCount > 0 ? "success" : "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(item.sessionId)}`,
    linkLabel: "Open chat trace",
    chips: [{ label: item.status }, { label: `${item.traceCount} traces` }],
    detailRows: [
      { label: "Conversation", value: shortId(item.sessionId) },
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
    default: "#94a3b8",
    error: "#f87171",
    info: "#67e8f9",
    success: "#5eead4",
    warning: "#fbbf24"
  };

  return colors[tone];
}

// Maps event tone to a subtle timeline border.
function eventBorderColor(tone: TraceEvent["tone"]): string {
  const colors: Record<TraceEvent["tone"], string> = {
    default: "rgba(255, 255, 255, 0.09)",
    error: "rgba(248, 113, 113, 0.30)",
    info: "rgba(103, 232, 249, 0.24)",
    success: "rgba(94, 234, 212, 0.24)",
    warning: "rgba(251, 191, 36, 0.28)"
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

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(245, 158, 11, 0.22)",
  borderRadius: "16px",
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
};

const summaryStripSx = {
  alignItems: "center",
  background: "rgba(255, 255, 255, 0.025)",
  border: "1px solid rgba(255, 255, 255, 0.07)",
  borderRadius: "14px",
  display: "flex",
  flexWrap: "wrap",
  gap: 1.25,
  px: 2,
  py: 1.5
};

const metricCellSx = {
  alignItems: "baseline",
  borderRight: { xs: 0, md: "1px solid rgba(255, 255, 255, 0.08)" },
  display: "flex",
  gap: 0.75,
  pr: { xs: 0, md: 1.5 }
};

const filterCountSx = {
  background: "rgba(255, 255, 255, 0.07)",
  borderRadius: "999px",
  color: "#9aa3b5",
  fontSize: "0.64rem",
  fontWeight: 900,
  minWidth: 24,
  px: 0.75,
  py: 0.25,
  textAlign: "center"
};

const timelineItemSx = {
  background: "rgba(255, 255, 255, 0.025)",
  border: "1px solid",
  borderRadius: "12px",
  color: "inherit",
  cursor: "pointer",
  display: "block",
  mb: 0.5,
  p: "13px 15px",
  textAlign: "left",
  width: "100%"
};

const panelEyebrowSx = {
  color: "#fbbf24",
  fontSize: "0.72rem",
  fontWeight: 900,
  letterSpacing: "0.06em",
  textTransform: "uppercase"
};

const emptyPanelSx = {
  background: "rgba(255, 255, 255, 0.035)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: "10px",
  color: "text.secondary",
  fontSize: "0.84rem",
  p: 1.5
};

const neutralChipSx = {
  backgroundColor: "rgba(148, 163, 184, 0.12)",
  color: "#cbd5e1",
  height: 24
};

// Maps a trace tone to target-style chip colors.
function chipSx(tone: TraceEvent["tone"]) {
  const styles: Record<TraceEvent["tone"], object> = {
    default: neutralChipSx,
    error: { backgroundColor: "rgba(248, 113, 113, 0.15)", color: "#fca5a5", height: 24 },
    info: { backgroundColor: "rgba(34, 211, 238, 0.14)", color: "#67e8f9", height: 24 },
    success: { backgroundColor: "rgba(52, 211, 153, 0.15)", color: "#6ee7b7", height: 24 },
    warning: { backgroundColor: "rgba(251, 191, 36, 0.14)", color: "#fcd34d", height: 24 }
  };

  return styles[tone];
}
