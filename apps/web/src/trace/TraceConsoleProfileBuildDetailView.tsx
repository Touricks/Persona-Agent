// Client-rendered read-only Profile Build Trace Console detail view.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import { Fragment, useState, type ReactNode } from "react";
import type {
  TraceConsoleProfileBuildDomainProgress,
  TraceConsoleProfileBuildExplainabilityResponse,
  TraceConsoleProfileBuildStepView
} from "@persona-memory/contracts";

import { profileBuildStepSlug } from "../i18n/build-step-labels";
import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import {
  groupProfileBuildToolCallsBySection,
  selectAgentRunSummary,
  selectSectionStatus,
  summarizeSectionStepProgress,
  type ProfileBuildToolCallSectionGroup
} from "../profile/profile-build-explainability";
import { AppShell } from "../shell/AppShell";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
import type { TraceConsoleProfileBuildDetailState, TraceConsoleUnavailableState } from "./trace-console-client";
import { formatModelCallTokenUsage, hasModelCallTokenUsage } from "./model-call-format";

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
  const { t } = useTranslation("trace");

  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <PageScrollShell
        header={
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.75}>
              <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
                {t("profileBuild.title")}
              </Typography>
              <Typography sx={{ color: "text.secondary", lineHeight: 1.65, maxWidth: 820 }}>
                {t("profileBuild.subtitle")}
              </Typography>
            </Stack>
            <Button
              LinkComponent={Link}
              href={`/workspaces/${encodeURIComponent(workspaceId)}/trace`}
              startIcon={<ArrowBackIcon />}
              sx={{ alignSelf: "flex-start" }}
              variant="outlined"
            >
              {t("common.backToTrace")}
            </Button>
          </Box>
        }
        screenLabel={t("profileBuild.title")}
      >
        {state.status === "ready"
          ? renderReadyProfileBuildTrace(t, state.data)
          : renderUnavailableProfileBuildTrace(t, state, profileBuildRunId)}
      </PageScrollShell>
    </AppShell>
  );
}

// Renders a typed unavailable state for Profile Build trace detail.
function renderUnavailableProfileBuildTrace(t: TFunction<"trace">, state: TraceConsoleUnavailableState, profileBuildRunId: string): ReactNode {
  return (
    <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2, mt: 3 }}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{t("profileBuild.unavailableTitle")}</Typography>
        <Typography>{state.message}</Typography>
        <Typography sx={{ color: "text.secondary" }}>{t("profileBuild.runLine", { id: shortId(profileBuildRunId) })}</Typography>
        {state.statusCode === undefined ? null : <Typography>{t("common.statusLine", { code: state.statusCode })}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders the loaded Profile Build trace detail response.
function renderReadyProfileBuildTrace(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Box
      sx={{
        display: "grid",
        gap: 2,
        gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) 340px" },
        gridTemplateRows: { lg: "minmax(0, 100%)" },
        height: { xs: "auto", lg: "100%" },
        minHeight: 0,
        overflow: { xs: "visible", lg: "hidden" }
      }}
    >
      <ScrollFillPane as="stack" fillMode="maxHeight" spacing={2} sx={{ pr: 0.5 }}>
        {renderStepTimeline(t, detail.stepViews)}
        {renderDomainProgress(t, detail.domainProgress)}
        {renderCandidateSummary(t, detail)}
      </ScrollFillPane>
      <ScrollFillPane as="stack" fillMode="maxHeight" spacing={2} sticky sx={{ maxHeight: "100%", overflowY: "auto", pr: 0.5 }}>
        {renderRunSummary(t, detail)}
        {renderProviderToolSummary(t, detail)}
        {renderMergeVersionHead(t, detail)}
        {renderIssuesAndWarnings(t, detail)}
      </ScrollFillPane>
    </Box>
  );
}

// Renders run-level status and scope counts.
function renderRunSummary(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography component="h2" sx={panelEyebrowSx}>
            {t("profileBuild.runSummary.heading")}
          </Typography>
          <Chip label={detail.run.status} size="small" sx={statusChipSx(detail.run.status)} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("profileBuild.runSummary.runChip", { id: shortId(detail.run.id) })} size="small" sx={neutralChipSx} />
          <Chip label={t("profileBuild.runSummary.sources", { count: detail.run.sourceDocumentIds.length })} size="small" sx={infoChipSx} />
          <Chip label={t("profileBuild.runSummary.targets", { count: detail.run.targetRoleIds.length })} size="small" sx={infoChipSx} />
          <Chip label={t("profileBuild.runSummary.contextRoles", { count: detail.run.contextRoleIds.length })} size="small" sx={infoChipSx} />
          <Chip label={t("profileBuild.runSummary.updated", { date: formatLocalDateTime(detail.run.updatedAt) })} size="small" sx={neutralChipSx} />
        </Box>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
          {t("profileBuild.runSummary.description")}
        </Typography>
      </Stack>
    </Box>
  );
}

// Renders logical build steps derived from persisted step rows. The five per-section extraction steps
// are rendered indented under the extract rollup, which carries an n/5 progress chip. This audit view
// keeps every sub-step expanded (no fold control) for full-read auditing.
function renderStepTimeline(t: TFunction<"trace">, steps: TraceConsoleProfileBuildStepView[]): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("profileBuild.steps.heading")}
        </Typography>
        <Stack spacing={1.25}>
          {steps.map((step, index) => {
            const children = step.children ?? [];
            const progress = children.length > 0 ? summarizeSectionStepProgress(children) : undefined;
            return (
              <Fragment key={step.stepName}>
                {renderProfileBuildTraceStepRow(t, step, { first: index === 0, isChild: false, progress })}
                {children.map((child) => renderProfileBuildTraceStepRow(t, child, { first: false, isChild: true }))}
              </Fragment>
            );
          })}
        </Stack>
      </Stack>
    </Box>
  );
}

// Renders one Profile Build trace step row (top-level or an indented section child). The rollup row
// shows an n/5 progress chip; child rows are indented under it.
function renderProfileBuildTraceStepRow(
  t: TFunction<"trace">,
  step: TraceConsoleProfileBuildStepView,
  options: { first: boolean; isChild: boolean; progress?: { completed: number; total: number } | undefined }
): ReactNode {
  const stepSlug = profileBuildStepSlug[step.stepName];
  return (
    <Stack
      key={step.stepName}
      spacing={0.75}
      sx={{
        borderTop: options.first ? 0 : "1px solid rgba(255, 255, 255, 0.08)",
        pl: options.isChild ? 1.75 : 0,
        pt: options.first ? 0 : 1.25
      }}
    >
      <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
        <Stack spacing={0.25}>
          <Typography sx={{ fontWeight: 900 }}>{stepSlug ? t(`common:buildStep.${stepSlug}.label`) : step.label}</Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.55 }}>
            {stepSlug ? t(`common:buildStep.${stepSlug}.description`) : step.description}
          </Typography>
        </Stack>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {options.progress === undefined ? null : (
            <Chip label={t("profile:build.timeline.sectionProgress", options.progress)} size="small" sx={infoChipSx} />
          )}
          <Chip label={step.status} size="small" sx={stepChipSx(step.status)} />
        </Box>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        <Chip label={step.hasPersistedRow ? t("profileBuild.steps.persistedRow") : t("profileBuild.steps.notPersisted")} size="small" sx={neutralChipSx} />
        {step.startedAt === undefined ? null : <Chip label={t("profileBuild.steps.started", { date: formatLocalDateTime(step.startedAt) })} size="small" sx={neutralChipSx} />}
        {step.finishedAt === undefined ? null : <Chip label={t("profileBuild.steps.finished", { date: formatLocalDateTime(step.finishedAt) })} size="small" sx={neutralChipSx} />}
        <Chip label={t("profileBuild.steps.outputFields", { count: Object.keys(step.outputSummary).length })} size="small" sx={infoChipSx} />
      </Box>
      {renderAgentRunSummaryLine(t, step.outputSummary)}
      {step.errorSummary === undefined ? null : (
        <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
          {t("profileBuild.steps.redactedError", { count: summaryFieldCount(step.errorSummary) })}
        </Alert>
      )}
    </Stack>
  );
}

// Renders the per-section extraction agent-runtime line (strategy, rounds, stop reason, and the
// distinct-tone fallback/section-status fields) when the step persisted an agentRunSummary. Steps
// without one (skeleton steps, pre-B4 rows) render nothing so the timeline stays unchanged for them.
function renderAgentRunSummaryLine(t: TFunction<"trace">, outputSummary: Record<string, unknown>): ReactNode {
  const summary = selectAgentRunSummary(outputSummary);
  if (summary === undefined) {
    return null;
  }

  const sectionStatus = selectSectionStatus(outputSummary);

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
      <Chip label={summary.strategy} size="small" sx={summary.strategy === "langchain" ? infoChipSx : neutralChipSx} />
      <Chip
        label={t(summary.rounds === 1 ? "profileBuild.steps.roundOne" : "profileBuild.steps.roundOther", { count: summary.rounds })}
        size="small"
        sx={neutralChipSx}
      />
      <Chip label={t("profileBuild.steps.stop", { reason: summary.stopReason })} size="small" sx={neutralChipSx} />
      {sectionStatus === undefined ? null : <Chip label={sectionStatus} size="small" sx={sectionStatusChipSx(sectionStatus)} />}
      {summary.fallbackReason === undefined ? null : <Chip label={t("profileBuild.steps.fallback", { reason: summary.fallbackReason })} size="small" sx={warningChipSx} />}
      {summary.noEvidenceReasonRedactions === undefined ? null : (
        <Chip label={t("profileBuild.steps.redactions", { count: summary.noEvidenceReasonRedactions })} size="small" sx={warningChipSx} />
      )}
    </Box>
  );
}

// Renders five-domain candidate progress without raw source text.
function renderDomainProgress(t: TFunction<"trace">, domainProgress: TraceConsoleProfileBuildDomainProgress[]): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("profileBuild.domainProgress.heading")}
        </Typography>
        <Grid container spacing={1.25}>
          {domainProgress.map((domain) => (
            <Grid key={domain.section} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Box sx={nestedPanelSx}>
                <Stack spacing={0.9}>
                  <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
                    <Typography sx={{ fontWeight: 900 }}>{profileDomainDisplayLabel(t, domain.section)}</Typography>
                    <Chip label={domain.status} size="small" sx={infoChipSx} />
                  </Box>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                    <Chip label={t("profileBuild.domainProgress.candidates", { count: domain.candidateCount })} size="small" sx={neutralChipSx} />
                    <Chip label={t("profileBuild.domainProgress.verified", { count: domain.verifiedCount })} size="small" sx={successChipSx} />
                    <Chip label={t("profileBuild.domainProgress.rejected", { count: domain.rejectedCount })} size="small" sx={domain.rejectedCount > 0 ? warningChipSx : neutralChipSx} />
                  </Box>
                </Stack>
              </Box>
            </Grid>
          ))}
        </Grid>
      </Stack>
    </Box>
  );
}

// Renders aggregate candidate verification and rejection summaries.
function renderCandidateSummary(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.candidateDetail.summaries.length === 0) {
    return <Box sx={emptyPanelSx}>{t("profileBuild.candidateSummary.empty")}</Box>;
  }

  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("profileBuild.candidateSummary.heading")}
        </Typography>
        <ExpandableListSection
          count={detail.candidateDetail.summaries.length}
          dialogTitle={t("profileBuild.candidateSummary.heading")}
          latest={renderCandidateSummaryCard(t, detail.candidateDetail.summaries[detail.candidateDetail.summaries.length - 1])}
        >
          <Grid container spacing={1.25}>
            {detail.candidateDetail.summaries.map((summary) => (
              <Grid key={`${summary.targetRoleId ?? "unassigned"}:${summary.section}`} size={{ xs: 12, md: 6 }}>
                {renderCandidateSummaryCard(t, summary)}
              </Grid>
            ))}
          </Grid>
        </ExpandableListSection>
      </Stack>
    </Box>
  );
}

// Renders one Profile Build candidate summary card from durable trace rows.
function renderCandidateSummaryCard(
  t: TFunction<"trace">,
  summary: TraceConsoleProfileBuildExplainabilityResponse["candidateDetail"]["summaries"][number] | undefined
): ReactNode {
  if (summary === undefined) {
    return null;
  }

  return (
    <Box sx={nestedPanelSx}>
      <Stack spacing={0.9}>
        <Typography sx={{ fontWeight: 900 }}>{profileDomainDisplayLabel(t, summary.section)}</Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("profileBuild.candidateSummary.candidates", { count: summary.totalCount })} size="small" sx={neutralChipSx} />
          <Chip label={t("profileBuild.candidateSummary.accepted", { count: summary.acceptedCount })} size="small" sx={successChipSx} />
          <Chip label={t("profileBuild.candidateSummary.rejected", { count: summary.rejectedCount })} size="small" sx={summary.rejectedCount > 0 ? warningChipSx : neutralChipSx} />
        </Box>
        {summary.rejectionReasons.length === 0 ? null : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {summary.rejectionReasons.map((reason) => (
              <Chip key={reason.reason} label={t("common.codeMessage", { code: reason.reason, message: reason.count })} size="small" sx={warningChipSx} />
            ))}
          </Box>
        )}
      </Stack>
    </Box>
  );
}

// Renders provider and workflow toolcall summaries without raw provider payloads.
function renderProviderToolSummary(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  const providerCounts = {
    parsed: detail.providerTraces.filter((trace) => trace.parseStatus === "parsed").length,
    rejected: detail.providerTraces.filter((trace) => trace.parseStatus === "rejected").length,
    failed: detail.providerTraces.filter((trace) => trace.parseStatus === "failed").length
  };

  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("profileBuild.provider.heading")}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("profileBuild.provider.workflowTools", { count: detail.workflowToolCalls.length })} size="small" sx={neutralChipSx} />
          <Chip label={t("profileBuild.provider.providerTraces", { count: detail.providerTraces.length })} size="small" sx={neutralChipSx} />
          <Chip label={t("profileBuild.provider.parsed", { count: providerCounts.parsed })} size="small" sx={successChipSx} />
          <Chip label={t("profileBuild.provider.rejected", { count: providerCounts.rejected })} size="small" sx={providerCounts.rejected > 0 ? warningChipSx : neutralChipSx} />
          <Chip label={t("profileBuild.provider.failed", { count: providerCounts.failed })} size="small" sx={providerCounts.failed > 0 ? errorChipSx : neutralChipSx} />
        </Box>
        {detail.providerTraces.length === 0 ? (
          <Box sx={emptyPanelSx}>{t("profileBuild.provider.empty")}</Box>
        ) : (
          <ExpandableListSection
            count={detail.providerTraces.length}
            dialogTitle={t("profileBuild.provider.dialogTitle")}
            latest={renderProviderTraceRow(t, detail.providerTraces[detail.providerTraces.length - 1])}
          >
            <Stack spacing={1}>
              {detail.providerTraces.map((trace) => (
                <ProviderTraceRow key={trace.id} t={t} trace={trace} />
              ))}
            </Stack>
          </ExpandableListSection>
        )}
        {renderWorkflowToolCalls(t, detail)}
      </Stack>
    </Box>
  );
}

// Renders the workflow tool-call list split into five per-section groups (folded to observed loop
// order) plus a flat list for the non-section skeleton rows, preserving the read-only presentation.
function renderWorkflowToolCalls(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.workflowToolCalls.length === 0) {
    return <Box sx={emptyPanelSx}>{t("profileBuild.workflow.empty")}</Box>;
  }

  const grouped = groupProfileBuildToolCallsBySection(detail.run.id, detail.workflowToolCalls);

  return (
    <Stack spacing={1}>
      {grouped.sectionGroups.map((group) => (
        <SectionToolCallGroup group={group} key={group.section} t={t} />
      ))}
      {grouped.ungrouped.length === 0 ? null : (
        <ExpandableListSection
          count={grouped.ungrouped.length}
          dialogTitle={t("profileBuild.workflow.dialogTitle")}
          latest={renderWorkflowToolCallRow(t, grouped.ungrouped[grouped.ungrouped.length - 1])}
        >
          <Stack spacing={1}>{grouped.ungrouped.map((toolCall) => renderWorkflowToolCallRow(t, toolCall))}</Stack>
        </ExpandableListSection>
      )}
    </Stack>
  );
}

// Renders one collapsible per-section group of extraction toolcalls; folding is view-only state and
// adds no write control, keeping the Trace Console read-only. Defaults to expanded for audit reading.
function SectionToolCallGroup({ group, t }: { group: ProfileBuildToolCallSectionGroup; t: TFunction<"trace"> }): ReactNode {
  const [expanded, setExpanded] = useState(true);
  const toolCallCount = group.toolCalls.length;

  return (
    <Box sx={sectionGroupPanelSx}>
      <Box
        aria-expanded={expanded}
        component="button"
        onClick={() => {
          setExpanded((previous) => !previous);
        }}
        sx={sectionGroupHeaderSx}
        type="button"
      >
        <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Typography sx={{ color: "#F5F7FB", fontWeight: 900 }}>{group.label}</Typography>
          <Chip
            label={t(toolCallCount === 1 ? "profileBuild.workflow.toolCallOne" : "profileBuild.workflow.toolCallOther", { count: toolCallCount })}
            size="small"
            sx={neutralChipSx}
          />
        </Stack>
        {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
      </Box>
      <Collapse in={expanded}>
        <Stack spacing={1} sx={{ mt: 1 }}>
          {group.toolCalls.map((toolCall) => renderWorkflowToolCallRow(t, toolCall))}
        </Stack>
      </Collapse>
    </Box>
  );
}

// Renders one workflow tool call row without adding write actions.
function renderWorkflowToolCallRow(t: TFunction<"trace">, toolCall: TraceConsoleProfileBuildExplainabilityResponse["workflowToolCalls"][number] | undefined): ReactNode {
  if (toolCall === undefined) {
    return null;
  }

  return (
    <TraceRow
      key={toolCall.id}
      label={toolCall.toolName}
      value={t("profileBuild.workflow.rowValue", { toolKind: toolCall.toolKind, status: toolCall.status, idempotencyKey: shortId(toolCall.idempotencyKey) })}
    />
  );
}

type ProfileBuildProviderTrace = TraceConsoleProfileBuildExplainabilityResponse["providerTraces"][number];

// Renders one collapsed provider trace summary line (used for the ExpandableListSection "latest" slot).
function renderProviderTraceRow(t: TFunction<"trace">, trace: ProfileBuildProviderTrace | undefined): ReactNode {
  if (trace === undefined) {
    return null;
  }

  return (
    <TraceRow
      key={trace.id}
      label={trace.providerSurfaceId}
      value={
        trace.parseStatus === "parsed" || trace.rejectionReason === undefined
          ? trace.parseStatus
          : t("common.codeMessage", { code: trace.parseStatus, message: trace.rejectionReason })
      }
    />
  );
}

// Renders one expandable provider trace row. Collapsed it shows the surface id, parse status, latency and
// token tiers (incl. reasoning tokens from the Ark usage record); expanded it surfaces the prompt template
// reference, model ref, call time, and the redacted request/response metadata this profile-build audit
// channel persists (092 slice 2: the profile-build side reuses provider_traces rather than the chat-scoped
// model-call refs, so the raw prompt/output text stays redacted here by the existing audit design).
function ProviderTraceRow({ t, trace }: { t: TFunction<"trace">; trace: ProfileBuildProviderTrace }): ReactNode {
  const [expanded, setExpanded] = useState(false);
  const usage = formatModelCallTokenUsage(trace.tokenUsage);
  const regionId = `provider-trace-${trace.id}`;

  return (
    <Box sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.07)", pt: 1 }}>
      <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        <Typography sx={{ color: "#F5F7FB", fontWeight: 900, overflowWrap: "anywhere" }}>{trace.providerSurfaceId}</Typography>
        <Chip
          label={trace.parseStatus}
          size="small"
          sx={trace.parseStatus === "parsed" ? successChipSx : trace.parseStatus === "rejected" ? warningChipSx : errorChipSx}
        />
        {trace.latencyMs === undefined ? null : (
          <Chip label={t("profileBuild.provider.latency", { count: trace.latencyMs })} size="small" sx={infoChipSx} />
        )}
        {usage.reasoningTokens === undefined ? null : (
          <Chip label={t("profileBuild.provider.reasoningTokens", { count: usage.reasoningTokens })} size="small" sx={warningChipSx} />
        )}
        {usage.totalTokens === undefined ? null : (
          <Chip label={t("profileBuild.provider.totalTokens", { count: usage.totalTokens })} size="small" sx={neutralChipSx} />
        )}
      </Box>
      <Button
        aria-controls={regionId}
        aria-expanded={expanded}
        data-testid="provider-trace-expand"
        onClick={() => setExpanded((previous) => !previous)}
        size="small"
        startIcon={expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
        sx={{ color: "#67e8f9", fontSize: "0.72rem", fontWeight: 800, mt: 0.5 }}
        variant="text"
      >
        {expanded ? t("profileBuild.provider.collapseDetails") : t("profileBuild.provider.expandDetails")}
      </Button>
      <Collapse in={expanded}>
        <Stack id={regionId} spacing={0.75} sx={{ pt: 0.5 }}>
          <ProviderTraceFact label={t("profileBuild.provider.promptTemplate")} value={trace.promptTemplateId} />
          <ProviderTraceFact label={t("profileBuild.provider.jsonSchema")} value={trace.jsonSchemaId} />
          <ProviderTraceFact label={t("profileBuild.provider.policyVersion")} value={trace.policyVersion} />
          {trace.modelRef === undefined ? null : <ProviderTraceFact label={t("profileBuild.provider.modelRef")} value={trace.modelRef} />}
          <ProviderTraceFact label={t("profileBuild.provider.calledAt")} value={formatLocalDateTime(trace.createdAt, undefined, "short")} />
          {hasModelCallTokenUsage(usage) ? (
            <ProviderTraceFact
              label={t("profileBuild.provider.tokenUsage")}
              value={t("profileBuild.provider.tokenUsageValue", {
                prompt: usage.promptTokens ?? 0,
                completion: usage.completionTokens ?? 0,
                reasoning: usage.reasoningTokens ?? 0,
                total: usage.totalTokens ?? 0
              })}
            />
          ) : null}
          <ProviderTraceJson label={t("profileBuild.provider.redactedRequest")} value={trace.redactedRequest} />
          {trace.redactedResponse === undefined ? null : (
            <ProviderTraceJson label={t("profileBuild.provider.redactedResponse")} value={trace.redactedResponse} />
          )}
          {trace.rejectionReason === undefined ? null : (
            <ProviderTraceFact label={t("profileBuild.provider.rejectionReason")} value={trace.rejectionReason} />
          )}
        </Stack>
      </Collapse>
    </Box>
  );
}

// Renders one labelled provider-trace fact line.
function ProviderTraceFact({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box>
      <Typography sx={{ color: "#8a93a8", fontSize: "0.68rem", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</Typography>
      <Typography sx={{ color: "#c7cede", fontSize: "0.8rem", overflowWrap: "anywhere" }}>{value}</Typography>
    </Box>
  );
}

// Renders one labelled provider-trace metadata object as bounded monospace JSON.
function ProviderTraceJson({ label, value }: { label: string; value: Record<string, unknown> }): ReactNode {
  return (
    <Box sx={{ background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: 1.25, p: 1 }}>
      <Typography sx={{ color: "text.secondary", fontSize: "0.72rem", fontWeight: 800 }}>{label}</Typography>
      <Typography component="pre" sx={{ fontFamily: "monospace", fontSize: "0.76rem", m: 0, maxHeight: 220, overflow: "auto", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
        {boundedProviderJson(value)}
      </Typography>
    </Box>
  );
}

// Serializes a redacted provider-trace metadata object as bounded pretty JSON.
function boundedProviderJson(value: Record<string, unknown>): string {
  const serialized = JSON.stringify(value, null, 2);

  return serialized.length > 2000 ? `${serialized.slice(0, 2000)}...` : serialized;
}

// Renders merge, version save, head movement, and retention outcomes.
function renderMergeVersionHead(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("profileBuild.merge.heading")}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={t("profileBuild.merge.mergeFields", { count: summaryFieldCount(detail.mergeSummary) })} size="small" sx={neutralChipSx} />
          <Chip label={t("profileBuild.merge.versionCommits", { count: detail.versionCommits.length })} size="small" sx={neutralChipSx} />
          <Chip label={t("profileBuild.merge.headMovements", { count: detail.headMovements.length })} size="small" sx={neutralChipSx} />
        </Box>
        {detail.versionCommits.length === 0 ? (
          <Box sx={emptyPanelSx}>{t("profileBuild.merge.noVersion")}</Box>
        ) : (
          <ExpandableListSection
            count={detail.versionCommits.length}
            dialogTitle={t("profileBuild.merge.dialogTitle")}
            latest={renderVersionCommitRow(t, detail.versionCommits[detail.versionCommits.length - 1])}
          >
            <Stack spacing={1}>{detail.versionCommits.map((commit) => renderVersionCommitRow(t, commit))}</Stack>
          </ExpandableListSection>
        )}
        {detail.headMovements.length === 0 ? null : (
          <Stack spacing={1}>
            {detail.headMovements.map((movement) => (
              <TraceRow
                key={movement.id}
                label={movement.reason}
                value={t("profileBuild.merge.pairValue", { left: movement.requestedBy, right: formatLocalDateTime(movement.createdAt) })}
              />
            ))}
          </Stack>
        )}
        {detail.retentionResult === undefined ? (
          <Box sx={emptyPanelSx}>{t("profileBuild.merge.noRetention")}</Box>
        ) : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            <Chip
              label={t(
                detail.retentionResult.discardedSourceDocumentIds.length === 1
                  ? "profileBuild.merge.sourceDiscardedOne"
                  : "profileBuild.merge.sourceDiscardedOther",
                { count: detail.retentionResult.discardedSourceDocumentIds.length }
              )}
              size="small"
              sx={warningChipSx}
            />
            <Chip label={t("profileBuild.merge.canonicalRedacted", { count: detail.retentionResult.redactedCanonicalMessageCount })} size="small" sx={neutralChipSx} />
          </Box>
        )}
      </Stack>
    </Box>
  );
}

// Renders one version commit row as immutable trace evidence.
function renderVersionCommitRow(t: TFunction<"trace">, commit: TraceConsoleProfileBuildExplainabilityResponse["versionCommits"][number] | undefined): ReactNode {
  if (commit === undefined) {
    return null;
  }

  return (
    <TraceRow
      key={commit.id}
      label={t("profileBuild.merge.versionLabel", { number: commit.commitNumber })}
      value={t("profileBuild.merge.pairValue", { left: commit.trigger, right: formatLocalDateTime(commit.createdAt) })}
    />
  );
}

// Renders investigation-only issues and redacted warnings.
function renderIssuesAndWarnings(t: TFunction<"trace">, detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.issues.length === 0 && detail.run.warnings.length === 0) {
    return null;
  }

  return (
    <Stack spacing={1.25}>
      {detail.issues.length === 0 ? null : (
        <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
          <Typography component="p" sx={{ fontWeight: 800 }}>
            {t("profileBuild.issues.heading")}
          </Typography>
          {detail.issues.map((issue) => (
            <Typography key={issue.id} component="p">
              {t("common.codeMessage", { code: issue.issueCode, message: issue.message })}
            </Typography>
          ))}
        </Alert>
      )}
      {detail.run.warnings.length === 0 ? null : (
        <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
          <Typography component="p" sx={{ fontWeight: 800 }}>
            {t("profileBuild.issues.warningsHeading")}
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

// Returns a compact field count for redacted summary objects.
function summaryFieldCount(value: Record<string, unknown>): number {
  return Object.keys(value).length;
}

// Maps the PersonaDocument domain enum to the shared common:personaDomain label slug.
const profileDomainLabelSlug: Record<TraceConsoleProfileBuildDomainProgress["section"], string> = {
  role_profile: "roleProfile",
  dialogue_style: "dialogueStyle",
  decision_action: "decisionAction",
  relationship_memory: "relationshipMemory",
  topic_memory: "topicMemory"
};

// Formats profile domain enums as user-facing labels via the shared personaDomain source.
function profileDomainDisplayLabel(t: TFunction<"trace">, section: TraceConsoleProfileBuildDomainProgress["section"]): string {
  return t(`common:personaDomain.${profileDomainLabelSlug[section]}`);
}

// Shortens stable ids for secondary metadata chips.
function shortId(value: string): string {
  return value.length > 14 ? `${value.slice(0, 10)}...` : value;
}

// Renders one secondary evidence row without promoting ids to primary UI.
function TraceRow({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box sx={{ borderTop: "1px solid rgba(255, 255, 255, 0.07)", pt: 1 }}>
      <Typography sx={{ color: "#F5F7FB", fontWeight: 900, overflowWrap: "anywhere" }}>{label}</Typography>
      <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }}>{value}</Typography>
    </Box>
  );
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(245, 158, 11, 0.22)",
  borderRadius: "16px",
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
};

const nestedPanelSx = {
  background: "rgba(255, 255, 255, 0.025)",
  border: "1px solid rgba(255, 255, 255, 0.07)",
  borderRadius: "10px",
  height: "100%",
  p: 1.25
};

const sectionGroupPanelSx = {
  background: "rgba(255, 255, 255, 0.025)",
  border: "1px solid rgba(255, 255, 255, 0.07)",
  borderRadius: "10px",
  p: 1.25
};

const sectionGroupHeaderSx = {
  alignItems: "center",
  background: "transparent",
  border: 0,
  color: "inherit",
  cursor: "pointer",
  display: "flex",
  gap: 1,
  justifyContent: "space-between",
  p: 0,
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

const successChipSx = {
  backgroundColor: "rgba(52, 211, 153, 0.15)",
  color: "#6ee7b7",
  height: 24
};

const warningChipSx = {
  backgroundColor: "rgba(251, 191, 36, 0.14)",
  color: "#fcd34d",
  height: 24
};

const infoChipSx = {
  backgroundColor: "rgba(34, 211, 238, 0.14)",
  color: "#67e8f9",
  height: 24
};

const errorChipSx = {
  backgroundColor: "rgba(248, 113, 113, 0.15)",
  color: "#fca5a5",
  height: 24
};

const neutralChipSx = {
  backgroundColor: "rgba(148, 163, 184, 0.12)",
  color: "#cbd5e1",
  height: 24
};

// Maps Profile Build run status to target-style chip colors.
function statusChipSx(status: TraceConsoleProfileBuildExplainabilityResponse["run"]["status"]) {
  if (status === "completed") {
    return successChipSx;
  }
  if (status === "failed" || status === "cancelled") {
    return errorChipSx;
  }
  if (status === "running") {
    return warningChipSx;
  }

  return infoChipSx;
}

// Maps Profile Build step status to target-style chip colors.
function stepChipSx(status: TraceConsoleProfileBuildStepView["status"]) {
  if (status === "succeeded") {
    return successChipSx;
  }
  if (status === "failed" || status === "rejected") {
    return errorChipSx;
  }
  if (status === "running" || status === "queued") {
    return warningChipSx;
  }

  return neutralChipSx;
}

// Maps a persisted per-section extraction status to chip colors (failed_* reads as an error tone).
function sectionStatusChipSx(sectionStatus: string) {
  if (sectionStatus === "extracted") {
    return successChipSx;
  }
  if (sectionStatus.startsWith("failed")) {
    return errorChipSx;
  }
  if (sectionStatus === "empty_no_evidence") {
    return warningChipSx;
  }

  return neutralChipSx;
}
