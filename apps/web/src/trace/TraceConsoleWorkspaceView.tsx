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
import type { TFunction } from "i18next";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { TraceConsoleOverviewResponse } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import { AppShell } from "../shell/AppShell";
import { DraggableDialog } from "../shell/DraggableDialog";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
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

const traceCategoryKeys: TraceCategory[] = [
  "import",
  "binding",
  "role_classification",
  "profile_build",
  "provider_tool_calls",
  "merge_version_head",
  "chat",
  "queue_worker",
  "issues"
];

// Renders a workspace-scoped Trace Console view.
export function TraceConsoleWorkspaceView({ workspaceId, state, expandListsForServerRender = false }: TraceConsoleWorkspaceViewProps): ReactNode {
  const { t } = useTranslation("trace");

  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <PageScrollShell
        header={
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography component="h1" data-testid="trace-console-title" sx={{ letterSpacing: 0 }} variant="h1">
              {t("workspaceView.title")}
            </Typography>
            <Chip label={t("workspaceView.readOnly")} size="small" sx={neutralChipSx} />
          </Stack>
        }
        screenLabel={t("workspaceView.title")}
        widthMode="workspace"
      >
        {state.status === "ready" ? (
          <ReadyTraceConsole data={state.data} expandListsForServerRender={expandListsForServerRender} workspaceId={workspaceId} />
        ) : (
          renderUnavailableTraceConsole(t, state)
        )}
      </PageScrollShell>
    </AppShell>
  );
}

// Renders the data-backed Trace Console overview.
function ReadyTraceConsole({ data, workspaceId, expandListsForServerRender = false }: { data: TraceConsoleOverviewResponse; expandListsForServerRender?: boolean; workspaceId: string }): ReactNode {
  const { t } = useTranslation("trace");
  const events = useMemo(() => buildTraceEvents(t, data, workspaceId), [t, data, workspaceId]);
  const [categoryFilter, setCategoryFilter] = useState<TraceCategoryFilter>("all");
  const [selectedEvent, setSelectedEvent] = useState<TraceEvent | undefined>(events[0]);
  const visibleEvents = events.filter((event) => categoryFilter === "all" || event.category === categoryFilter);
  const latestEvent = events[0];
  const metrics = [
    { key: "imports", label: t("workspaceView.metric.importsLabel"), value: data.imports.length, detail: t("workspaceView.metric.importsDetail") },
    { key: "profileBuilds", label: t("workspaceView.metric.profileBuildsLabel"), value: data.profileBuilds.length, detail: t("workspaceView.metric.profileBuildsDetail") },
    {
      key: "personaVersions",
      label: t("workspaceView.metric.personaVersionsLabel"),
      value: events.filter((event) => event.category === "merge_version_head").length,
      detail: t("workspaceView.metric.personaVersionsDetail")
    },
    { key: "chatTraces", label: t("workspaceView.metric.chatTracesLabel"), value: data.chatSessions.length, detail: t("workspaceView.metric.chatTracesDetail") },
    { key: "warnings", label: t("workspaceView.metric.warningsLabel"), value: data.issues.length, detail: t("workspaceView.metric.warningsDetail") }
  ];

  return (
    <Stack spacing={2.25} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
      <Box sx={{ ...summaryStripSx, flexShrink: 0 }}>
        {metrics.map((metric) => (
          <MetricStat key={metric.key} label={metric.label} value={metric.value} detail={metric.detail} />
        ))}
        <Box sx={{ flex: 1 }} />
        <Typography sx={{ alignSelf: "center", color: "#5a6478", fontSize: "0.74rem", whiteSpace: "nowrap" }}>
          {t("workspaceView.lastUpdated", { date: latestEvent === undefined ? "-" : formatLocalDateTime(latestEvent.occurredAt, undefined, "short") })}
        </Typography>
      </Box>

      <Box
        sx={{
          display: "grid",
          flex: { lg: 1 },
          gap: 2,
          gridTemplateColumns: { xs: "1fr", lg: "196px minmax(0, 1fr) 340px" },
          gridTemplateRows: { lg: "minmax(0, 100%)" },
          height: { xs: "auto", lg: "100%" },
          minHeight: 0,
          overflow: { xs: "visible", lg: "hidden" }
        }}
      >
        <TraceCategoryFilters categoryFilter={categoryFilter} events={events} onChange={setCategoryFilter} t={t} />
        <ScrollFillPane dataTestId="trace-timeline-pane" fillMode="height">
          <TraceEventTimeline events={visibleEvents} expandListsForServerRender={expandListsForServerRender} onSelect={setSelectedEvent} selectedEventId={selectedEvent?.id} t={t} />
        </ScrollFillPane>
        <ScrollFillPane dataTestId="trace-detail-pane" fillMode="height">
          <TraceEventDetailPanel event={selectedEvent} t={t} />
        </ScrollFillPane>
      </Box>
    </Stack>
  );
}

// Renders an unavailable-state panel when the API cannot supply trace data.
function renderUnavailableTraceConsole(t: TFunction<"trace">, state: TraceConsoleUnavailableState): ReactNode {
  return (
    <Alert
      icon={<WarningAmberIcon fontSize="inherit" />}
      severity="warning"
      sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}
    >
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{t("workspaceView.unavailableTitle")}</Typography>
        <Typography>{state.message}</Typography>
        {state.statusCode === undefined ? null : <Typography>{t("common.statusLine", { code: state.statusCode })}</Typography>}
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
  onChange,
  t
}: {
  categoryFilter: TraceCategoryFilter;
  events: TraceEvent[];
  onChange(nextFilter: TraceCategoryFilter): void;
  t: TFunction<"trace">;
}): ReactNode {
  const counts = countEventsByCategory(events);

  return (
    <Box aria-label={t("workspaceView.filters.aria")} sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
      <TraceFilterButton active={categoryFilter === "all"} count={events.length} label={t("workspaceView.filters.all")} onClick={() => onChange("all")} />
      {traceCategoryKeys.map((key) => (
        <TraceFilterButton
          active={categoryFilter === key}
          count={counts.get(key) ?? 0}
          key={key}
          label={categoryLabel(t, key)}
          onClick={() => onChange(key)}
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
  expandListsForServerRender = false,
  t
}: {
  events: TraceEvent[];
  expandListsForServerRender?: boolean;
  onSelect(event: TraceEvent): void;
  selectedEventId: string | undefined;
  t: TFunction<"trace">;
}): ReactNode {
  const [expanded, setExpanded] = useState(expandListsForServerRender);
  const newestEvent = events[0];

  if (newestEvent === undefined) {
    return (
      <Box sx={{ ...glassPanelSx, minHeight: 260 }}>
        <Typography sx={{ color: "text.secondary", textAlign: "center" }}>{t("workspaceView.timeline.empty")}</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ pr: 0.5 }}>
      <Typography component="h2" sx={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: "1.05rem", fontWeight: 900, mb: 1 }}>
        {t("workspaceView.timeline.heading")}
      </Typography>
      <Typography sx={{ color: "text.secondary", fontSize: "0.82rem", mb: 1.5 }}>
        {t("workspaceView.timeline.description")}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", justifyContent: "space-between", mb: 1 }}>
        <Chip label={t("workspaceView.timeline.total", { count: events.length })} size="small" sx={{ bgcolor: "rgba(255, 255, 255, 0.06)", color: "text.secondary", fontWeight: 700 }} />
        {events.length <= 1 ? null : (
          <Button onClick={() => setExpanded(true)} size="small" variant="outlined">
            {t("workspaceView.timeline.expand")}
          </Button>
        )}
      </Stack>
      <TraceEventTimelineItem event={newestEvent} onSelect={onSelect} selected={newestEvent.id === selectedEventId} t={t} />
      <DraggableDialog
        disablePortalForServerRender={expandListsForServerRender}
        onClose={() => setExpanded(false)}
        open={expanded}
        title={t("workspaceView.timeline.heading")}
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
              t={t}
            />
          ))}
        </Box>
      </DraggableDialog>
    </Box>
  );
}

// Renders one read-only timeline item with a real inline detail expander and optional detail-route
// navigation. The card select affordance, the expand toggle, and the detail-page link are siblings —
// never nested interactive elements — so the "展开详情" control actually toggles and the HTML is valid.
function TraceEventTimelineItem({ event, onSelect, selected, t }: { event: TraceEvent; onSelect(event: TraceEvent): void; selected: boolean; t: TFunction<"trace"> }): ReactNode {
  const [detailExpanded, setDetailExpanded] = useState(false);
  const detailRegionId = `trace-event-detail-${event.id}`;

  return (
    <Box sx={{ borderLeft: "2px solid rgba(255, 255, 255, 0.09)", pb: 1.5, pl: 2.25, position: "relative" }}>
      <Box aria-hidden="true" sx={{ bgcolor: chipColor(event.tone), borderRadius: "999px", height: 10, left: -0.75, position: "absolute", top: 14, width: 10 }} />
      <Box sx={{ ...timelineItemSx, borderColor: selected ? "rgba(103, 232, 249, 0.42)" : eventBorderColor(event.tone) }}>
        <Box
          component="button"
          onClick={() => onSelect(event)}
          sx={{ background: "transparent", border: 0, color: "inherit", cursor: "pointer", display: "block", p: 0, textAlign: "left", width: "100%" }}
          type="button"
        >
          <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, mb: 0.75 }}>
            <Typography component="span" sx={{ color: "#9aa3b5", fontSize: "0.68rem", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase" }}>
              {categoryLabel(t, event.category)}
            </Typography>
            <Typography component="span" sx={{ color: "#5a6478", fontSize: "0.68rem" }}>
              {formatLocalDateTime(event.occurredAt, undefined, "short")}
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Chip label={event.chips[0]?.label ?? event.tone} size="small" sx={chipSx(event.tone)} />
          </Box>
          <Typography sx={{ color: "#F5F7FB", fontWeight: 900, mb: 0.3, overflowWrap: "anywhere", textAlign: "left" }}>{event.title}</Typography>
          <Typography sx={{ color: "#8a93a8", fontSize: "0.72rem", mb: 0.75, overflow: "hidden", textAlign: "left", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {event.subtitle}
          </Typography>
          <Typography sx={{ color: "#c7cede", fontSize: "0.76rem", lineHeight: 1.55, textAlign: "left" }}>{event.detailRows[0]?.value ?? event.subtitle}</Typography>
        </Box>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, mt: 1 }}>
          <Button
            aria-controls={detailRegionId}
            aria-expanded={detailExpanded}
            data-testid="trace-event-expand-details"
            onClick={() => setDetailExpanded((previous) => !previous)}
            size="small"
            sx={{ color: "#67e8f9", fontSize: "0.72rem", fontWeight: 800, minWidth: 0, px: 0.5 }}
            variant="text"
          >
            {detailExpanded ? t("workspaceView.timeline.collapseDetails") : t("workspaceView.timeline.expandDetails")}
          </Button>
          {event.href === undefined ? null : (
            <Button LinkComponent={Link} href={event.href} size="small" variant="outlined">
              {event.linkLabel}
            </Button>
          )}
        </Box>
        {detailExpanded ? (
          <Stack id={detailRegionId} spacing={1} sx={{ mt: 1 }}>
            {event.detailRows.map((row) => (
              <TraceDetailRow key={row.label} label={row.label} value={row.value} />
            ))}
          </Stack>
        ) : null}
      </Box>
    </Box>
  );
}

// Renders the read-only side sheet for one selected timeline event.
function TraceEventDetailPanel({ event, t }: { event: TraceEvent | undefined; t: TFunction<"trace"> }): ReactNode {
  return (
    <Box aria-label={t("workspaceView.detail.heading")} sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Stack spacing={0.5}>
          <Typography component="h2" sx={panelEyebrowSx}>
            {t("workspaceView.detail.heading")}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
            {event === undefined ? t("workspaceView.detail.placeholder") : categoryLabel(t, event.category)}
          </Typography>
        </Stack>
        {event === undefined ? (
          <Box sx={emptyPanelSx}>{t("workspaceView.detail.empty")}</Box>
        ) : (
          <>
            <Stack spacing={0.8}>
              <Typography sx={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 900 }}>{event.title}</Typography>
              <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>{event.subtitle}</Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Chip label={categoryLabel(t, event.category)} size="small" sx={chipSx(event.tone)} />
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
function buildTraceEvents(t: TFunction<"trace">, data: TraceConsoleOverviewResponse, workspaceId: string): TraceEvent[] {
  const events: TraceEvent[] = [];

  data.imports.forEach((item) => {
    events.push(importEvent(t, item));
    if (item.speakerCount > 0) {
      events.push(bindingEvent(t, item));
    }
  });
  data.profileBuilds.forEach((item) => {
    events.push(roleClassificationEvent(t, item));
    events.push(profileBuildEvent(t, item, workspaceId));
    if (item.workflowToolCallCount > 0 || item.providerTraceCount > 0) {
      events.push(providerToolEvent(t, item, workspaceId));
    }
    if (item.status === "completed" || item.status === "completed_no_delta" || item.status === "completed_partial") {
      events.push(mergeVersionHeadEvent(t, item, workspaceId));
    }
  });
  data.chatSessions.forEach((item) => {
    events.push(chatEvent(t, item, workspaceId));
  });
  data.queueOutbox.forEach((item) => {
    events.push(queueOutboxEvent(t, item));
  });
  data.workerRuns.forEach((item) => {
    events.push(workerRunEvent(t, item));
  });
  data.issues.forEach((item) => {
    events.push(issueEvent(t, item, workspaceId));
  });

  return events.sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime());
}

// Builds an import timeline event from a persisted source summary.
function importEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["imports"][number]): TraceEvent {
  return {
    id: `import:${item.sourceDocumentId}`,
    category: "import",
    title: sourceKindLabel(t, item.sourceKind),
    subtitle: t("workspaceView.event.importSubtitle", { count: item.canonicalMessageCount }),
    occurredAt: item.createdAt,
    tone: item.parseStatus === "failed" ? "error" : item.parseStatus === "warning" ? "warning" : "success",
    chips: [
      { label: item.parseStatus, tone: item.parseStatus === "failed" ? "error" : item.parseStatus === "warning" ? "warning" : "success" },
      { label: item.lifecycleStatus },
      { label: t("workspaceView.event.speakers", { count: item.speakerCount }) }
    ],
    detailRows: [
      { label: t("workspaceView.row.source"), value: shortId(item.sourceDocumentId) },
      { label: t("workspaceView.row.parseStatus"), value: item.parseStatus },
      { label: t("workspaceView.row.lifecycle"), value: item.lifecycleStatus },
      { label: t("workspaceView.row.importQuality"), value: item.importQualityStatus ?? t("common.notRecorded") }
    ]
  };
}

// Builds a speaker-binding event from source import counts.
function bindingEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["imports"][number]): TraceEvent {
  return {
    id: `binding:${item.sourceDocumentId}`,
    category: "binding",
    title: t("workspaceView.event.bindingTitle"),
    subtitle: t("workspaceView.event.bindingSubtitle", { count: item.speakerCount }),
    occurredAt: item.createdAt,
    tone: "info",
    chips: [{ label: t("workspaceView.event.speakers", { count: item.speakerCount }) }, { label: item.lifecycleStatus }],
    detailRows: [
      { label: t("workspaceView.row.source"), value: shortId(item.sourceDocumentId) },
      { label: t("workspaceView.row.canonicalMessages"), value: String(item.canonicalMessageCount) }
    ]
  };
}

// Builds a role-classification event from a Profile Build run scope.
function roleClassificationEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["profileBuilds"][number]): TraceEvent {
  return {
    id: `role-classification:${item.profileBuildRunId}`,
    category: "role_classification",
    title: t("workspaceView.event.roleClassificationTitle"),
    subtitle: t(
      item.targetRoleIds.length === 1 ? "workspaceView.event.roleClassificationSubtitleOne" : "workspaceView.event.roleClassificationSubtitleOther",
      { count: item.targetRoleIds.length }
    ),
    occurredAt: item.createdAt,
    tone: item.targetRoleIds.length > 0 ? "success" : "warning",
    chips: [
      { label: t("workspaceView.event.targets", { count: item.targetRoleIds.length }) },
      { label: t("workspaceView.event.sources", { count: item.sourceDocumentIds.length }) }
    ],
    detailRows: [
      { label: t("workspaceView.row.profileBuild"), value: shortId(item.profileBuildRunId) },
      { label: t("workspaceView.row.targetRoleCount"), value: String(item.targetRoleIds.length) },
      { label: t("workspaceView.row.sourceCount"), value: String(item.sourceDocumentIds.length) }
    ]
  };
}

// Builds a Profile Build run event with a detail-page link.
function profileBuildEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["profileBuilds"][number], workspaceId: string): TraceEvent {
  return {
    id: `profile-build:${item.profileBuildRunId}`,
    category: "profile_build",
    title: t("workspaceView.event.profileBuildTitle"),
    subtitle: t("workspaceView.event.profileBuildSubtitle", { count: item.stepCount }),
    occurredAt: item.updatedAt,
    tone: profileBuildTone(item.status),
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.profileBuildRunId)}`,
    linkLabel: t("workspaceView.link.openProfileBuildTrace"),
    chips: [{ label: item.status, tone: profileBuildTone(item.status) }, { label: t("workspaceView.event.steps", { count: item.stepCount }) }],
    detailRows: [
      { label: t("workspaceView.row.profileBuild"), value: shortId(item.profileBuildRunId) },
      { label: t("workspaceView.row.status"), value: item.status },
      { label: t("workspaceView.row.workflowToolCalls"), value: String(item.workflowToolCallCount) },
      { label: t("workspaceView.row.providerTraces"), value: String(item.providerTraceCount) }
    ]
  };
}

// Builds a provider/tool-call event from Profile Build counters.
function providerToolEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["profileBuilds"][number], workspaceId: string): TraceEvent {
  return {
    id: `provider-tool:${item.profileBuildRunId}`,
    category: "provider_tool_calls",
    title: t("workspaceView.event.providerToolTitle"),
    subtitle: t("workspaceView.event.providerToolSubtitle", { tools: item.workflowToolCallCount, providers: item.providerTraceCount }),
    occurredAt: item.updatedAt,
    tone: "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.profileBuildRunId)}`,
    linkLabel: t("workspaceView.link.openProfileBuildTrace"),
    chips: [
      { label: t("workspaceView.event.tools", { count: item.workflowToolCallCount }) },
      { label: t("workspaceView.event.providers", { count: item.providerTraceCount }) }
    ],
    detailRows: [
      { label: t("workspaceView.row.profileBuild"), value: shortId(item.profileBuildRunId) },
      { label: t("workspaceView.row.workflowToolCalls"), value: String(item.workflowToolCallCount) },
      { label: t("workspaceView.row.providerTraces"), value: String(item.providerTraceCount) }
    ]
  };
}

// Builds a merge/version/head event from completed build state.
function mergeVersionHeadEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["profileBuilds"][number], workspaceId: string): TraceEvent {
  return {
    id: `merge-version-head:${item.profileBuildRunId}`,
    category: "merge_version_head",
    title: t("workspaceView.event.mergeVersionHeadTitle"),
    subtitle: t("workspaceView.event.mergeVersionHeadSubtitle", { status: item.status }),
    occurredAt: item.updatedAt,
    tone: item.status === "completed" ? "success" : "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/profile-build/${encodeURIComponent(item.profileBuildRunId)}`,
    linkLabel: t("workspaceView.link.openProfileBuildTrace"),
    chips: [{ label: item.status, tone: item.status === "completed" ? "success" : "info" }],
    detailRows: [
      { label: t("workspaceView.row.profileBuild"), value: shortId(item.profileBuildRunId) },
      { label: t("workspaceView.row.updated"), value: formatLocalDateTime(item.updatedAt, undefined, "short") }
    ]
  };
}

// Builds a Persona Chat event with a trace detail link.
function chatEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["chatSessions"][number], workspaceId: string): TraceEvent {
  return {
    id: `chat:${item.sessionId}`,
    category: "chat",
    title: t("workspaceView.event.chatTitle"),
    subtitle: t("workspaceView.event.chatSubtitle", { messages: item.messageCount, tools: item.toolCallCount, traces: item.traceCount }),
    occurredAt: item.updatedAt,
    tone: item.traceCount > 0 ? "success" : "info",
    href: `/workspaces/${encodeURIComponent(workspaceId)}/trace/chat/${encodeURIComponent(item.sessionId)}`,
    linkLabel: t("workspaceView.link.openChatTrace"),
    chips: [{ label: item.status }, { label: t("workspaceView.event.traces", { count: item.traceCount }) }],
    detailRows: [
      { label: t("workspaceView.row.conversation"), value: shortId(item.sessionId) },
      { label: t("workspaceView.row.targetRole"), value: shortId(item.targetRoleId) },
      { label: t("workspaceView.row.updated"), value: formatLocalDateTime(item.updatedAt, undefined, "short") }
    ]
  };
}

// Builds a durable queue outbox event.
function queueOutboxEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["queueOutbox"][number]): TraceEvent {
  return {
    id: `queue:${item.outboxId}`,
    category: "queue_worker",
    title: item.jobName,
    subtitle: t("workspaceView.event.queueSubtitle", { queue: item.queueName, count: item.attemptCount }),
    occurredAt: item.createdAt,
    tone: item.status === "sent" ? "success" : item.status === "pending" ? "info" : "warning",
    chips: [{ label: item.status }, { label: item.queueName }],
    detailRows: [
      { label: t("workspaceView.row.outbox"), value: shortId(item.outboxId) },
      { label: t("workspaceView.row.queue"), value: item.queueName },
      { label: t("workspaceView.row.attempts"), value: String(item.attemptCount) }
    ]
  };
}

// Builds a worker runtime event.
function workerRunEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["workerRuns"][number]): TraceEvent {
  return {
    id: `worker:${item.workerRunId}`,
    category: "queue_worker",
    title: item.workerName,
    subtitle: t("workspaceView.event.workerSubtitle", { queue: item.queueName, attempt: item.attemptNumber }),
    occurredAt: item.finishedAt ?? item.startedAt,
    tone: item.status === "succeeded" ? "success" : item.status === "running" ? "warning" : "error",
    chips: [{ label: item.status }, { label: item.queueName }],
    detailRows: [
      { label: t("workspaceView.row.workerRun"), value: shortId(item.workerRunId) },
      { label: t("workspaceView.row.job"), value: item.jobId },
      { label: t("workspaceView.row.started"), value: formatLocalDateTime(item.startedAt, undefined, "short") },
      { label: t("workspaceView.row.finished"), value: item.finishedAt === undefined ? t("workspaceView.event.stillRunning") : formatLocalDateTime(item.finishedAt, undefined, "short") }
    ]
  };
}

// Builds an investigation-only TraceIssue event.
function issueEvent(t: TFunction<"trace">, item: TraceConsoleOverviewResponse["issues"][number], workspaceId: string): TraceEvent {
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
    ...(href === undefined ? {} : { href, linkLabel: t("workspaceView.link.openProfileBuildTrace") }),
    chips: [{ label: item.severity, tone: item.severity }, { label: item.traceScope }],
    detailRows: [
      { label: t("workspaceView.row.issue"), value: shortId(item.id) },
      { label: t("workspaceView.row.scope"), value: item.traceScope },
      { label: t("workspaceView.row.scopeId"), value: shortId(item.scopeId) },
      { label: t("workspaceView.row.message"), value: item.message }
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
function categoryLabel(t: TFunction<"trace">, category: TraceCategory): string {
  return t(`workspaceView.category.${category}`);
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
function sourceKindLabel(t: TFunction<"trace">, sourceKind: TraceConsoleOverviewResponse["imports"][number]["sourceKind"]): string {
  return sourceKind === "agent_chat_transcript" ? t("workspaceView.event.importTitleAgent") : t("workspaceView.event.importTitleConversation");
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
