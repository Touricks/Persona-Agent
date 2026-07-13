"use client";

import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import FilterAltRoundedIcon from "@mui/icons-material/FilterAltRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  workspaceModelCallRetentionAvailabilitySchema,
  type WorkspaceModelCallAvailability,
  type WorkspaceModelCallMetadata
} from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import { AppShell } from "../shell/AppShell";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
import {
  listWorkspaceModelCalls,
  type TraceUnavailableState,
  type WorkspaceModelCallFilters,
  type WorkspaceModelCallListState
} from "./workspace-model-call-client";

interface WorkspaceModelCallTimelineViewProps {
  initialState: WorkspaceModelCallListState;
  workspaceId: string;
}

interface FilterDraft {
  from: string;
  modelRef: string;
  providerSurfaceId: string;
  status: "" | "failed" | "succeeded";
  to: string;
}

const emptyFilters: FilterDraft = { from: "", modelRef: "", providerSurfaceId: "", status: "", to: "" };

export function WorkspaceModelCallTimelineView({ initialState, workspaceId }: WorkspaceModelCallTimelineViewProps): ReactNode {
  const { t } = useTranslation("trace");
  const [state, setState] = useState(initialState);
  const [draft, setDraft] = useState<FilterDraft>(emptyFilters);
  const [activeFilters, setActiveFilters] = useState<WorkspaceModelCallFilters>({});
  const [loadingMore, setLoadingMore] = useState(false);

  async function applyFilters(event: FormEvent): Promise<void> {
    event.preventDefault();
    const filters = normalizeFilters(draft);
    setActiveFilters(filters);
    setState({ status: "loading" });
    setState(await listWorkspaceModelCalls(workspaceId, filters));
  }

  async function clearFilters(): Promise<void> {
    setDraft(emptyFilters);
    setActiveFilters({});
    setState({ status: "loading" });
    setState(await listWorkspaceModelCalls(workspaceId));
  }

  async function retry(): Promise<void> {
    setState({ status: "loading" });
    setState(await listWorkspaceModelCalls(workspaceId, activeFilters));
  }

  async function loadMore(cursor: string): Promise<void> {
    if (state.status !== "ready") return;
    setLoadingMore(true);
    const next = await listWorkspaceModelCalls(workspaceId, { ...activeFilters, cursor });
    setLoadingMore(false);
    if (next.status !== "ready") {
      setState(next);
      return;
    }
    setState({ status: "ready", data: { ...next.data, modelCalls: [...state.data.modelCalls, ...next.data.modelCalls] } });
  }

  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <PageScrollShell
        header={
          <Stack spacing={0.75}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
              <Typography component="h1" data-testid="trace-console-title" variant="h1">
                {t("modelCalls.timeline.title")}
              </Typography>
              <Chip label={t("modelCalls.common.readOnly")} size="small" sx={neutralChipSx} />
            </Stack>
            <Typography sx={{ color: "text.secondary", maxWidth: 760 }}>{t("modelCalls.timeline.description")}</Typography>
          </Stack>
        }
        screenLabel={t("modelCalls.timeline.title")}
        widthMode="workspace"
      >
        <Stack spacing={1.5} sx={{ height: { lg: "100%" }, minHeight: 0 }}>
          <FilterBar draft={draft} onApply={applyFilters} onChange={setDraft} onClear={clearFilters} t={t} />
          <ScrollFillPane dataTestId="trace-model-call-timeline" fillMode="height">
            {renderTimelineBody(t, state, workspaceId, retry, loadMore, loadingMore)}
          </ScrollFillPane>
        </Stack>
      </PageScrollShell>
    </AppShell>
  );
}

function FilterBar({
  draft,
  onApply,
  onChange,
  onClear,
  t
}: {
  draft: FilterDraft;
  onApply(event: FormEvent): void;
  onChange(next: FilterDraft): void;
  onClear(): void;
  t: TFunction<"trace">;
}): ReactNode {
  return (
    <Box component="form" onSubmit={onApply} sx={filterPanelSx}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <FilterAltRoundedIcon sx={{ color: "#67e8f9", fontSize: 19 }} />
        <TextField
          label={t("modelCalls.filters.status")}
          onChange={(event) => onChange({ ...draft, status: event.target.value as FilterDraft["status"] })}
          select
          size="small"
          sx={filterFieldSx}
          value={draft.status}
        >
          <MenuItem value="">{t("modelCalls.filters.anyStatus")}</MenuItem>
          <MenuItem value="succeeded">{t("modelCalls.status.succeeded")}</MenuItem>
          <MenuItem value="failed">{t("modelCalls.status.failed")}</MenuItem>
        </TextField>
        <TextField
          label={t("modelCalls.filters.model")}
          onChange={(event) => onChange({ ...draft, modelRef: event.target.value })}
          size="small"
          sx={filterFieldSx}
          value={draft.modelRef}
        />
        <TextField
          label={t("modelCalls.filters.surface")}
          onChange={(event) => onChange({ ...draft, providerSurfaceId: event.target.value })}
          size="small"
          sx={filterFieldSx}
          value={draft.providerSurfaceId}
        />
        <TextField
          label={t("modelCalls.filters.from")}
          onChange={(event) => onChange({ ...draft, from: event.target.value })}
          size="small"
          slotProps={{ inputLabel: { shrink: true } }}
          sx={timeFieldSx}
          type="datetime-local"
          value={draft.from}
        />
        <TextField
          label={t("modelCalls.filters.to")}
          onChange={(event) => onChange({ ...draft, to: event.target.value })}
          size="small"
          slotProps={{ inputLabel: { shrink: true } }}
          sx={timeFieldSx}
          type="datetime-local"
          value={draft.to}
        />
        <Button type="submit" variant="contained">{t("modelCalls.filters.apply")}</Button>
        <Button onClick={onClear} type="button" variant="text">{t("modelCalls.filters.clear")}</Button>
      </Stack>
    </Box>
  );
}

function renderTimelineBody(
  t: TFunction<"trace">,
  state: WorkspaceModelCallListState,
  workspaceId: string,
  retry: () => void,
  loadMore: (cursor: string) => void,
  loadingMore: boolean
): ReactNode {
  if (state.status === "loading") return <TimelineSkeleton t={t} />;
  if (state.status === "unavailable") return <UnavailablePanel retry={retry} state={state} t={t} />;

  const retention = retentionFromAvailability(state.data.availability);
  return (
    <Stack spacing={1.25}>
      <AvailabilityPanel availability={state.data.availability} t={t} />
      {retention?.reason === "retention_expired" && retention.unavailableCount > 0 ? (
        <Alert icon={<WarningAmberRoundedIcon />} severity="info" sx={noticeSx}>
          <Typography sx={{ fontWeight: 800 }}>{t("modelCalls.retention.title")}</Typography>
          <Typography>{t("modelCalls.retention.summary", { count: retention.unavailableCount })}</Typography>
          {retention.range === undefined ? null : (
            <Typography>
              {t("modelCalls.retention.range", {
                from: formatLocalDateTime(retention.range.oldestStartedAt, undefined, "short"),
                to: formatLocalDateTime(retention.range.newestStartedAt, undefined, "short")
              })}
            </Typography>
          )}
        </Alert>
      ) : null}
      {state.data.modelCalls.length === 0 ? (
        <Box sx={emptyPanelSx}>
          <Typography component="h2" sx={{ fontWeight: 900 }}>{t("modelCalls.timeline.emptyTitle")}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{t("modelCalls.timeline.emptyBody")}</Typography>
        </Box>
      ) : (
        <Stack aria-label={t("modelCalls.timeline.aria")} component="ol" spacing={1} sx={{ listStyle: "none", m: 0, p: 0 }}>
          {state.data.modelCalls.map((call) => <TimelineRow call={call} key={call.modelCallId} t={t} workspaceId={workspaceId} />)}
        </Stack>
      )}
      {state.data.nextCursor === undefined ? null : (
        <Button disabled={loadingMore} onClick={() => loadMore(state.data.nextCursor!)} sx={{ alignSelf: "center" }} variant="outlined">
          {loadingMore ? t("modelCalls.timeline.loadingMore") : t("modelCalls.timeline.loadMore")}
        </Button>
      )}
    </Stack>
  );
}

function TimelineRow({ call, t, workspaceId }: { call: WorkspaceModelCallMetadata; t: TFunction<"trace">; workspaceId: string }): ReactNode {
  return (
    <Box component="li">
      <Box
        component={Link}
        href={`/workspaces/${encodeURIComponent(workspaceId)}/trace/model-calls/${encodeURIComponent(call.modelCallId)}`}
        sx={timelineRowSx}
      >
        <Stack spacing={0.8} sx={{ minWidth: 0, width: "100%" }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <AccessTimeRoundedIcon sx={{ color: "#67e8f9", fontSize: 18 }} />
            <Typography component="time" dateTime={call.startedAt} sx={{ color: "#f8fafc", fontWeight: 900 }}>
              {formatLocalDateTime(call.startedAt, undefined, "short")}
            </Typography>
            <Chip label={statusLabel(t, call.status)} size="small" sx={call.status === "succeeded" ? successChipSx : errorChipSx} />
            <Chip label={t("modelCalls.timeline.duration", { value: call.durationMs })} size="small" sx={neutralChipSx} />
            <Chip label={tokenLabel(t, call.tokenUsage?.totalTokens)} size="small" sx={neutralChipSx} />
          </Stack>
          <Stack direction="row" spacing={0.8} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography sx={{ color: "#dbeafe", fontWeight: 800, overflowWrap: "anywhere" }}>{call.modelRef}</Typography>
            <Chip label={call.providerSurfaceId} size="small" sx={infoChipSx} />
            <Chip label={call.promptVersion} size="small" sx={versionChipSx} />
            <Chip label={call.experimentArm} size="small" sx={armChipSx} />
            <Chip label={captureLabel(t, call.captureState)} size="small" sx={call.captureState === "payload_ready" ? neutralChipSx : warningChipSx} />
          </Stack>
        </Stack>
      </Box>
    </Box>
  );
}

function TimelineSkeleton({ t }: { t: TFunction<"trace"> }): ReactNode {
  return (
    <Stack aria-label={t("modelCalls.timeline.loading")} spacing={1}>
      {[0, 1, 2, 3].map((key) => (
        <Box key={key} sx={timelineRowSx}>
          <Stack spacing={1} sx={{ width: "100%" }}>
            <Skeleton height={22} variant="rounded" width="45%" />
            <Skeleton height={20} variant="rounded" width="72%" />
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function AvailabilityPanel({ availability, t }: { availability: WorkspaceModelCallAvailability; t: TFunction<"trace"> }): ReactNode {
  if (availability.state === "current") return null;
  const severity = availability.state === "warning" ? "warning" : availability.state === "failed" ? "error" : "info";
  return (
    <Alert severity={severity} sx={noticeSx}>
      <Typography sx={{ fontWeight: 900 }}>{t(`modelCalls.availability.${availability.state}.title`)}</Typography>
      <Typography>{t(`modelCalls.availability.${availability.state}.body`)}</Typography>
      {availability.state === "warning" ? <CapacityFacts availability={availability} t={t} /> : null}
    </Alert>
  );
}

function CapacityFacts({ availability, t }: { availability: WorkspaceModelCallAvailability; t: TFunction<"trace"> }): ReactNode {
  const detail = availability.detail;
  const candidate = typeof detail?.candidateBytes === "number" ? detail.candidateBytes : undefined;
  const limit = typeof detail?.limitBytes === "number" ? detail.limitBytes : undefined;
  return candidate === undefined || limit === undefined ? null : (
    <Typography>{t("modelCalls.availability.warning.capacity", { candidate, limit })}</Typography>
  );
}

function UnavailablePanel({ retry, state, t }: { retry: () => void; state: TraceUnavailableState; t: TFunction<"trace"> }): ReactNode {
  const canRetry = state.code === "network_error" || state.code === "response_invalid" || (state.statusCode !== undefined && state.statusCode >= 500);
  const kind = state.statusCode === 401 ? "unauthorized" : state.statusCode === 403 ? "forbidden" : state.statusCode === 404 ? "missing" : "network";
  return (
    <Alert severity="error" sx={noticeSx}>
      <Stack spacing={1}>
        <Typography sx={{ fontWeight: 900 }}>{t(`modelCalls.unavailable.${kind}.title`)}</Typography>
        <Typography>{t(`modelCalls.unavailable.${kind}.body`)}</Typography>
        {state.statusCode === undefined ? null : <Typography>{t("modelCalls.common.statusCode", { code: state.statusCode })}</Typography>}
        {state.traceAvailability === undefined ? null : <AvailabilityPanel availability={state.traceAvailability} t={t} />}
        {canRetry ? <Button onClick={retry} sx={{ alignSelf: "flex-start" }} variant="outlined">{t("modelCalls.common.retryRead")}</Button> : null}
      </Stack>
    </Alert>
  );
}

function normalizeFilters(draft: FilterDraft): WorkspaceModelCallFilters {
  return {
    ...(draft.status === "" ? {} : { status: draft.status }),
    ...(draft.modelRef.trim().length === 0 ? {} : { modelRef: draft.modelRef.trim() }),
    ...(draft.providerSurfaceId.trim().length === 0 ? {} : { providerSurfaceId: draft.providerSurfaceId.trim() }),
    ...(draft.from.length === 0 ? {} : { from: new Date(draft.from).toISOString() }),
    ...(draft.to.length === 0 ? {} : { to: new Date(draft.to).toISOString() })
  };
}

function retentionFromAvailability(availability: WorkspaceModelCallAvailability) {
  const result = workspaceModelCallRetentionAvailabilitySchema.safeParse(availability.detail?.retention);
  return result.success ? result.data : undefined;
}

function statusLabel(t: TFunction<"trace">, status: WorkspaceModelCallMetadata["status"]): string {
  return t(`modelCalls.status.${status}`);
}

function captureLabel(t: TFunction<"trace">, state: WorkspaceModelCallMetadata["captureState"]): string {
  return t(`modelCalls.capture.${state}`);
}

function tokenLabel(t: TFunction<"trace">, total: number | undefined): string {
  return total === undefined ? t("modelCalls.tokens.notReported") : t("modelCalls.tokens.total", { count: total });
}

const filterPanelSx = { background: "rgba(10, 18, 36, 0.72)", border: "1px solid rgba(148, 163, 184, 0.14)", borderRadius: 2.5, p: 1.25 };
const filterFieldSx = { minWidth: { xs: "100%", sm: 150 }, flex: { sm: "1 1 150px" } };
const timeFieldSx = { minWidth: { xs: "100%", sm: 190 } };
const timelineRowSx = {
  alignItems: "center",
  background: "linear-gradient(135deg, rgba(15, 27, 50, 0.92), rgba(12, 20, 38, 0.88))",
  border: "1px solid rgba(103, 232, 249, 0.12)",
  borderRadius: 2.5,
  color: "inherit",
  display: "flex",
  minHeight: 64,
  p: "10px 14px",
  textDecoration: "none",
  transition: "border-color 120ms ease, transform 120ms ease",
  "&:hover": { borderColor: "rgba(103, 232, 249, 0.38)", transform: "translateY(-1px)" },
  "&:focus-visible": { outline: "2px solid #67e8f9", outlineOffset: 2 }
};
const emptyPanelSx = { ...timelineRowSx, alignItems: "flex-start", flexDirection: "column", minHeight: 140, justifyContent: "center" };
const noticeSx = { bgcolor: "rgba(10, 18, 36, 0.72)", border: "1px solid rgba(148, 163, 184, 0.18)", borderRadius: 2.5 };
const neutralChipSx = { bgcolor: "rgba(148, 163, 184, 0.11)", color: "#cbd5e1" };
const infoChipSx = { bgcolor: "rgba(34, 211, 238, 0.10)", color: "#a5f3fc" };
const successChipSx = { bgcolor: "rgba(16, 185, 129, 0.14)", color: "#6ee7b7" };
const errorChipSx = { bgcolor: "rgba(248, 113, 113, 0.14)", color: "#fca5a5" };
const warningChipSx = { bgcolor: "rgba(245, 158, 11, 0.14)", color: "#fcd34d" };
const versionChipSx = { bgcolor: "rgba(34, 211, 238, 0.12)", color: "#67e8f9", fontWeight: 800 };
const armChipSx = { bgcolor: "rgba(168, 85, 247, 0.13)", color: "#d8b4fe", fontWeight: 800 };
