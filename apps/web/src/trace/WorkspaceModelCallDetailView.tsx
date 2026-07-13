"use client";

import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Skeleton,
  Stack,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  workspaceModelCallRetentionAvailabilitySchema,
  type WorkspaceModelCallAvailability,
  type WorkspaceModelCallMetadata,
  type WorkspaceModelCallRecord
} from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import { AppShell } from "../shell/AppShell";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { PageScrollShell } from "../shell/PageScrollShell";
import {
  getWorkspaceModelCall,
  type TraceUnavailableState,
  type WorkspaceModelCallDetailState
} from "./workspace-model-call-client";

interface WorkspaceModelCallDetailViewProps {
  initialState: WorkspaceModelCallDetailState;
  modelCallId: string;
  workspaceId: string;
}

export function WorkspaceModelCallDetailView({ initialState, modelCallId, workspaceId }: WorkspaceModelCallDetailViewProps): ReactNode {
  const { t } = useTranslation("trace");
  const [state, setState] = useState(initialState);

  async function retry(): Promise<void> {
    setState({ status: "loading" });
    setState(await getWorkspaceModelCall(workspaceId, modelCallId));
  }

  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <PageScrollShell
        header={
          <Stack spacing={1.25}>
            <Button
              component={Link}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
              startIcon={<ArrowBackRoundedIcon />}
              sx={{ alignSelf: "flex-start" }}
              variant="text"
            >
              {t("modelCalls.detail.back")}
            </Button>
            <Typography component="h1" data-testid="trace-model-call-detail-title" variant="h1">
              {t("modelCalls.detail.title")}
            </Typography>
          </Stack>
        }
        screenLabel={t("modelCalls.detail.title")}
        widthMode="workspace"
      >
        {renderDetailBody(t, state, retry)}
      </PageScrollShell>
    </AppShell>
  );
}

function renderDetailBody(t: TFunction<"trace">, state: WorkspaceModelCallDetailState, retry: () => void): ReactNode {
  if (state.status === "loading") return <DetailSkeleton t={t} />;
  if (state.status === "unavailable") return <UnavailableDetail retry={retry} state={state} t={t} />;

  const { availability, modelCall, record } = state.data;
  const readable =
    (availability.state === "current" || availability.state === "warning")
    && record !== undefined;
  return (
    <Stack spacing={1.5} sx={{ pb: 2 }}>
      <MetadataHeader metadata={modelCall} t={t} />
      <AvailabilityDetail availability={availability} metadata={modelCall} t={t} />
      {readable ? (
        <>
          <Alert icon={<LockRoundedIcon />} severity="warning" sx={noticeSx}>
            <Typography sx={{ fontWeight: 900 }}>{t("modelCalls.sensitive.title")}</Typography>
            <Typography>{t("modelCalls.sensitive.body")}</Typography>
          </Alert>
          <Box data-testid="trace-model-call-input-output" sx={inputOutputGridSx}>
            <InputPanel record={record} t={t} />
            <OutputPanel record={record} t={t} />
          </Box>
          <CaptureStrip record={record} t={t} />
        </>
      ) : (
        <Box data-testid="trace-model-call-record-unavailable" sx={emptyPanelSx}>
          <Typography component="h2" sx={{ fontWeight: 900 }}>{t("modelCalls.detail.recordUnavailableTitle")}</Typography>
          <Typography sx={{ color: "text.secondary" }}>{availabilityBody(t, availability)}</Typography>
        </Box>
      )}
    </Stack>
  );
}

function MetadataHeader({ metadata, t }: { metadata: WorkspaceModelCallMetadata; t: TFunction<"trace"> }): ReactNode {
  return (
    <Box sx={panelSx}>
      <Stack spacing={1.25}>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Typography component="time" dateTime={metadata.startedAt} sx={{ fontSize: "1.05rem", fontWeight: 900 }}>
            {formatLocalDateTime(metadata.startedAt, undefined, "short")}
          </Typography>
          <Chip label={t(`modelCalls.status.${metadata.status}`)} size="small" sx={metadata.status === "succeeded" ? successChipSx : errorChipSx} />
          <Chip label={t("modelCalls.timeline.duration", { value: metadata.durationMs })} size="small" sx={neutralChipSx} />
          <Chip label={tokenTotal(t, metadata.tokenUsage?.totalTokens)} size="small" sx={neutralChipSx} />
          <Chip label={metadata.modelRef} size="small" sx={infoChipSx} />
          <Chip label={metadata.providerSurfaceId} size="small" sx={infoChipSx} />
        </Stack>
        <Box sx={factGridSx}>
          <Fact label={t("modelCalls.identity.template")} value={metadata.promptTemplateId} />
          <Fact label={t("modelCalls.identity.version")} value={metadata.promptVersion} />
          <Fact label={t("modelCalls.identity.arm")} value={metadata.experimentArm} />
          <Fact label={t("modelCalls.identity.hash")} value={metadata.contentHash} monospace />
          <Fact label={t("modelCalls.identity.contract")} value={metadata.promptContractId} />
          <Fact label={t("modelCalls.identity.supply")} value={metadata.supplyLayoutId} />
          <Fact label={t("modelCalls.identity.schema")} value={metadata.responseSchemaId} />
          <Fact label={t("modelCalls.identity.policy")} value={metadata.policyVersion} />
          <Fact label={t("modelCalls.identity.provider")} value={metadata.provider} />
          <Fact label={t("modelCalls.identity.providerStatus")} value={metadata.providerStatus ?? t("modelCalls.common.notReported")} />
          <Fact label={t("modelCalls.identity.completedAt")} value={formatLocalDateTime(metadata.completedAt, undefined, "short")} />
        </Box>
        <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap" }}>
          <ParameterChips parameters={metadata.parameters} t={t} />
          <UsageChips metadata={metadata} t={t} />
        </Stack>
      </Stack>
    </Box>
  );
}

function InputPanel({ record, t }: { record: WorkspaceModelCallRecord; t: TFunction<"trace"> }): ReactNode {
  return (
    <Box sx={panelSx}>
      <Typography component="h2" sx={panelTitleSx}>{t("modelCalls.input.title")}</Typography>
      <BoundedScrollPane dataTestId="trace-model-call-input-pane" maxHeight={520} sx={{ height: { lg: 520 }, mt: 1 }}>
        <TraceSection label={t("modelCalls.input.instructions")} value={record.input.instructions} emptyLabel={t("modelCalls.common.notReported")} />
        <TraceSection label={t("modelCalls.input.messages")} value={record.input.messagesOrStructuredInput} />
        <TraceSection
          label={t("modelCalls.input.toolsParameters")}
          value={{ tools: record.input.tools ?? [], parameters: record.input.parameters }}
        />
      </BoundedScrollPane>
    </Box>
  );
}

function OutputPanel({ record, t }: { record: WorkspaceModelCallRecord; t: TFunction<"trace"> }): ReactNode {
  const succeeded = record.status === "succeeded";
  const modelToolCalls = modelToolCallsForOutput(record.output);
  const modelReply = modelReplyForResponse(record.output?.response);
  const providerDiagnostics = providerDiagnosticsForResponse(record.output?.response);
  return (
    <Box sx={panelSx}>
      <Typography component="h2" sx={panelTitleSx}>{t("modelCalls.output.title")}</Typography>
      <BoundedScrollPane dataTestId="trace-model-call-output-pane" maxHeight={520} sx={{ height: { lg: 520 }, mt: 1 }}>
        {succeeded ? (
          <>
            <TraceSection
              label={t("modelCalls.output.response")}
              value={modelReply}
              emptyLabel={modelToolCalls.length > 0 ? t("modelCalls.output.toolCallOnly") : t("modelCalls.output.textNotReported")}
            />
            <TraceSection
              label={t("modelCalls.output.toolCalls")}
              value={modelToolCalls.length > 0 ? modelToolCalls : undefined}
              emptyLabel={t("modelCalls.common.noneReported")}
            />
            {providerDiagnostics === undefined ? null : (
              <TraceSection
                defaultExpanded={false}
                label={t("modelCalls.output.providerDiagnostics")}
                value={providerDiagnostics}
              />
            )}
          </>
        ) : (
          <Alert severity="error" sx={nestedAlertSx}>
            <Typography sx={{ fontWeight: 900 }}>{t("modelCalls.output.failedTitle")}</Typography>
            <Typography>{t("modelCalls.output.failedBody")}</Typography>
          </Alert>
        )}
        <TraceSection label={t("modelCalls.output.providerResult")} value={record.providerResult} emptyLabel={t("modelCalls.common.notReported")} />
        <TraceSection label={t("modelCalls.output.usage")} value={record.tokenUsage} emptyLabel={t("modelCalls.tokens.notReported")} />
        {record.error === undefined ? null : <TraceSection label={t("modelCalls.output.error")} value={record.error} />}
      </BoundedScrollPane>
    </Box>
  );
}

// Projects the user-relevant model text out of an OpenAI-compatible Responses envelope. The
// top-level aggregate wins so an envelope that repeats the same text in output[] is shown once.
function modelReplyForResponse(response: unknown): string | undefined {
  if (typeof response === "string") return nonEmptyText(response);
  if (!isRecord(response)) return undefined;

  const aggregate = nonEmptyText(response.output_text);
  if (aggregate !== undefined) return aggregate;

  const nestedText = Array.isArray(response.output)
    ? response.output
      .filter(isRecord)
      .filter((item) => item.type === "message")
      .flatMap((item) => Array.isArray(item.content) ? item.content : [])
      .filter(isRecord)
      .filter((content) => content.type === "output_text" || content.type === "text")
      .map((content) => nonEmptyText(content.text))
      .filter((text): text is string => text !== undefined)
      .join("")
    : "";
  if (nestedText.length > 0) return nestedText;

  // Some already-normalized capture producers persist a single text field rather than the full
  // provider envelope. Keep that supported without promoting arbitrary objects to model output.
  return nonEmptyText(response.text);
}

function nonEmptyText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

// Raw object/array provider shapes remain available for debugging, but never occupy the primary
// model-reply surface. Direct text needs no duplicate diagnostic copy.
function providerDiagnosticsForResponse(response: unknown): unknown {
  return typeof response === "string" || response === undefined || response === null ? undefined : response;
}

function modelToolCallsForOutput(output: WorkspaceModelCallRecord["output"]): unknown[] {
  if (output?.modelToolCalls !== undefined && output.modelToolCalls.length > 0) {
    return output.modelToolCalls;
  }
  if (!isRecord(output?.response) || !Array.isArray(output.response.output)) {
    return [];
  }
  return output.response.output
    .filter(isRecord)
    .filter((item) => item.type === "function_call" && typeof item.name === "string")
    .map((item) => {
      const callId = firstString(item.call_id, item.callId, item.id);
      const itemId = typeof item.id === "string" && item.id !== callId ? item.id : undefined;
      return {
        type: "function_call",
        name: item.name,
        arguments: parseToolCallArguments(item.arguments),
        ...(callId === undefined ? {} : { callId }),
        ...(itemId === undefined ? {} : { itemId }),
        ...(typeof item.status === "string" ? { status: item.status } : {})
      };
    });
}

function parseToolCallArguments(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function firstString(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === "string");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function TraceSection({
  defaultExpanded = true,
  emptyLabel,
  label,
  value
}: {
  defaultExpanded?: boolean;
  emptyLabel?: string;
  label: string;
  value: unknown;
}): ReactNode {
  const id = `trace-section-${stableId(label)}`;
  return (
    <Accordion defaultExpanded={defaultExpanded} disableGutters sx={accordionSx}>
      <AccordionSummary aria-controls={`${id}-content`} expandIcon={<ExpandMoreRoundedIcon />} id={`${id}-header`}>
        <Typography sx={{ fontWeight: 800 }}>{label}</Typography>
      </AccordionSummary>
      <AccordionDetails id={`${id}-content`}>
        {value === undefined || value === null ? (
          <Typography sx={{ color: "text.secondary" }}>{emptyLabel}</Typography>
        ) : (
          <Box component="pre" sx={rawValueSx}>{serialize(value)}</Box>
        )}
      </AccordionDetails>
    </Accordion>
  );
}

function CaptureStrip({ record, t }: { record: WorkspaceModelCallRecord; t: TFunction<"trace"> }): ReactNode {
  return (
    <Box sx={captureStripSx}>
      <Chip label={t("modelCalls.capture.record.complete")} size="small" sx={successChipSx} />
      <Fact label={t("modelCalls.capture.checksum")} value={record.capture.completeRecordSha256} monospace />
      <Fact label={t("modelCalls.capture.redaction")} value={record.capture.redactionVersion} />
      <Fact label={t("modelCalls.capture.recovery")} value={t(`modelCalls.capture.recoveryState.${record.capture.recoveryCopy.state}`)} />
    </Box>
  );
}

function AvailabilityDetail({
  availability,
  metadata,
  t
}: {
  availability: WorkspaceModelCallAvailability;
  metadata: WorkspaceModelCallMetadata;
  t: TFunction<"trace">;
}): ReactNode {
  if (availability.state === "current") return null;
  const measured = metadata.captureFailure?.measuredBytes;
  const limit = metadata.captureFailure?.limitBytes;
  return (
    <Alert severity={availability.state === "warning" ? "warning" : availability.state === "failed" ? "error" : "info"} sx={noticeSx}>
      <Typography sx={{ fontWeight: 900 }}>{t(`modelCalls.availability.${availability.state}.title`)}</Typography>
      <Typography>{availabilityBody(t, availability)}</Typography>
      {availability.code === "capture_size_limit_exceeded" && measured !== undefined && limit !== undefined ? (
        <Typography>{t("modelCalls.capture.sizeFacts", { measured, limit })}</Typography>
      ) : null}
    </Alert>
  );
}

function UnavailableDetail({ retry, state, t }: { retry: () => void; state: TraceUnavailableState; t: TFunction<"trace"> }): ReactNode {
  const canRetry = state.code === "network_error" || state.code === "response_invalid" || (state.statusCode !== undefined && state.statusCode >= 500);
  const kind = state.statusCode === 401 ? "unauthorized" : state.statusCode === 403 ? "forbidden" : state.statusCode === 404 ? "missing" : "network";
  return (
    <Alert severity="error" sx={noticeSx}>
      <Stack spacing={1}>
        <Typography sx={{ fontWeight: 900 }}>{t(`modelCalls.unavailable.${kind}.title`)}</Typography>
        <Typography>{t(`modelCalls.unavailable.${kind}.body`)}</Typography>
        {state.statusCode === undefined ? null : <Typography>{t("modelCalls.common.statusCode", { code: state.statusCode })}</Typography>}
        {state.traceAvailability === undefined ? null : <UnavailableAvailabilityContext availability={state.traceAvailability} t={t} />}
        {canRetry ? <Button onClick={retry} sx={{ alignSelf: "flex-start" }} variant="outlined">{t("modelCalls.common.retryRead")}</Button> : null}
      </Stack>
    </Alert>
  );
}

function UnavailableAvailabilityContext({ availability, t }: { availability: WorkspaceModelCallAvailability; t: TFunction<"trace"> }): ReactNode {
  const retention = workspaceModelCallRetentionAvailabilitySchema.safeParse(availability.detail?.retention);
  if (retention.success && retention.data.reason === "retention_expired" && retention.data.unavailableCount > 0) {
    return <Typography>{t("modelCalls.retention.summary", { count: retention.data.unavailableCount })}</Typography>;
  }
  return availability.state === "current" ? null : <Typography>{availabilityBody(t, availability)}</Typography>;
}

function DetailSkeleton({ t }: { t: TFunction<"trace"> }): ReactNode {
  return (
    <Stack aria-label={t("modelCalls.detail.loading")} spacing={1.5}>
      <Skeleton height={150} variant="rounded" />
      <Box sx={inputOutputGridSx}>
        <Skeleton height={520} variant="rounded" />
        <Skeleton height={520} variant="rounded" />
      </Box>
    </Stack>
  );
}

function Fact({ label, monospace = false, value }: { label: string; monospace?: boolean; value: string }): ReactNode {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ color: "#7c8aa5", fontSize: "0.7rem", fontWeight: 700 }}>{label}</Typography>
      <Typography sx={{ fontFamily: monospace ? "monospace" : "inherit", fontSize: "0.8rem", overflowWrap: "anywhere" }}>{value}</Typography>
    </Box>
  );
}

function ParameterChips({ parameters, t }: { parameters: WorkspaceModelCallRecord["parameters"]; t: TFunction<"trace"> }): ReactNode {
  const values = [
    parameters.reasoningEffort === undefined ? undefined : t("modelCalls.parameters.reasoning", { value: parameters.reasoningEffort }),
    parameters.thinkingType === undefined ? undefined : t("modelCalls.parameters.thinking", { value: parameters.thinkingType }),
    parameters.maxOutputTokens === undefined ? undefined : t("modelCalls.parameters.maxOutput", { value: parameters.maxOutputTokens }),
    parameters.stream === undefined ? undefined : t("modelCalls.parameters.stream", { value: parameters.stream ? t("modelCalls.common.yes") : t("modelCalls.common.no") })
  ].filter((value): value is string => value !== undefined);
  return values.length === 0
    ? <Chip label={t("modelCalls.parameters.notReported")} size="small" sx={neutralChipSx} />
    : <>{values.map((value) => <Chip key={value} label={value} size="small" sx={neutralChipSx} />)}</>;
}

function UsageChips({ metadata, t }: { metadata: WorkspaceModelCallMetadata; t: TFunction<"trace"> }): ReactNode {
  const usage = metadata.tokenUsage;
  if (usage === undefined) return null;
  const values = [
    usage.inputTokens === undefined ? undefined : t("modelCalls.tokens.input", { count: usage.inputTokens }),
    usage.outputTokens === undefined ? undefined : t("modelCalls.tokens.output", { count: usage.outputTokens }),
    usage.reasoningTokens === undefined ? undefined : t("modelCalls.tokens.reasoning", { count: usage.reasoningTokens }),
    usage.cachedInputTokens === undefined ? undefined : t("modelCalls.tokens.cached", { count: usage.cachedInputTokens })
  ].filter((value): value is string => value !== undefined);
  return <>{values.map((value) => <Chip key={value} label={value} size="small" sx={neutralChipSx} />)}</>;
}

function availabilityBody(t: TFunction<"trace">, availability: WorkspaceModelCallAvailability): string {
  if (availability.code === "capture_size_limit_exceeded") return t("modelCalls.availability.captureSize.body");
  if (availability.code?.startsWith("canonical_snapshot")) return t("modelCalls.availability.canonical.body");
  if (availability.state === "current") return t("modelCalls.availability.canonical.body");
  return t(`modelCalls.availability.${availability.state}.body`);
}

function tokenTotal(t: TFunction<"trace">, total: number | undefined): string {
  return total === undefined ? t("modelCalls.tokens.notReported") : t("modelCalls.tokens.total", { count: total });
}

function serialize(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function stableId(value: string): string {
  let hash = 0;
  for (const character of value) hash = ((hash << 5) - hash + character.charCodeAt(0)) | 0;
  return Math.abs(hash).toString(36);
}

const panelSx = { background: "rgba(10, 18, 36, 0.80)", border: "1px solid rgba(103, 232, 249, 0.14)", borderRadius: 2.5, minWidth: 0, p: 1.5 };
const panelTitleSx = { color: "#e2e8f0", fontSize: "0.82rem", fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase" };
const factGridSx = { display: "grid", gap: 1.25, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(5, minmax(0, 1fr))" } };
const inputOutputGridSx = { display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, minWidth: 0 };
const captureStripSx = { ...panelSx, alignItems: "center", display: "grid", gap: 1.25, gridTemplateColumns: { xs: "1fr", md: "auto 2fr 1fr 1fr" } };
const accordionSx = { background: "rgba(15, 23, 42, 0.52)", border: "1px solid rgba(148, 163, 184, 0.10)", boxShadow: "none", color: "inherit", mb: 1, "&:before": { display: "none" } };
const rawValueSx = { background: "rgba(2, 6, 23, 0.74)", borderRadius: 1.5, color: "#cbd5e1", fontFamily: "monospace", fontSize: "0.75rem", lineHeight: 1.6, m: 0, maxWidth: "100%", overflowWrap: "anywhere", overflowX: "auto", p: 1.25, whiteSpace: "pre-wrap" };
const noticeSx = { bgcolor: "rgba(10, 18, 36, 0.76)", border: "1px solid rgba(148, 163, 184, 0.18)", borderRadius: 2.5 };
const nestedAlertSx = { bgcolor: "rgba(127, 29, 29, 0.12)", mb: 1 };
const emptyPanelSx = { ...panelSx, minHeight: 160 };
const neutralChipSx = { bgcolor: "rgba(148, 163, 184, 0.11)", color: "#cbd5e1" };
const infoChipSx = { bgcolor: "rgba(34, 211, 238, 0.10)", color: "#a5f3fc" };
const successChipSx = { bgcolor: "rgba(16, 185, 129, 0.14)", color: "#6ee7b7" };
const errorChipSx = { bgcolor: "rgba(248, 113, 113, 0.14)", color: "#fca5a5" };
