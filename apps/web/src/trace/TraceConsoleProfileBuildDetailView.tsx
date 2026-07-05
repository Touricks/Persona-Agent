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
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type {
  TraceConsoleProfileBuildDomainProgress,
  TraceConsoleProfileBuildExplainabilityResponse,
  TraceConsoleProfileBuildStepView
} from "@persona-memory/contracts";

import {
  groupProfileBuildToolCallsBySection,
  selectAgentRunSummary,
  selectSectionStatus,
  type ProfileBuildToolCallSectionGroup
} from "../profile/profile-build-explainability";
import { AppShell } from "../shell/AppShell";
import { ExpandableListSection } from "../shell/ExpandableListSection";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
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
      <PageScrollShell
        header={
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.75}>
              <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
                Profile Build Trace
              </Typography>
              <Typography sx={{ color: "text.secondary", lineHeight: 1.65, maxWidth: 820 }}>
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
        }
        screenLabel="Profile Build Trace"
      >
        {state.status === "ready"
          ? renderReadyProfileBuildTrace(state.data)
          : renderUnavailableProfileBuildTrace(state, profileBuildRunId)}
      </PageScrollShell>
    </AppShell>
  );
}

// Renders a typed unavailable state for Profile Build trace detail.
function renderUnavailableProfileBuildTrace(state: TraceConsoleUnavailableState, profileBuildRunId: string): ReactNode {
  return (
    <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2, mt: 3 }}>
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
        {renderStepTimeline(detail.stepViews)}
        {renderDomainProgress(detail.domainProgress)}
        {renderCandidateSummary(detail)}
      </ScrollFillPane>
      <ScrollFillPane as="stack" fillMode="maxHeight" spacing={2} sticky sx={{ maxHeight: "100%", overflowY: "auto", pr: 0.5 }}>
        {renderRunSummary(detail)}
        {renderProviderToolSummary(detail)}
        {renderMergeVersionHead(detail)}
        {renderIssuesAndWarnings(detail)}
      </ScrollFillPane>
    </Box>
  );
}

// Renders run-level status and scope counts.
function renderRunSummary(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography component="h2" sx={panelEyebrowSx}>
            Run summary
          </Typography>
          <Chip label={detail.run.status} size="small" sx={statusChipSx(detail.run.status)} />
        </Box>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`run ${shortId(detail.run.id)}`} size="small" sx={neutralChipSx} />
          <Chip label={`${detail.run.sourceDocumentIds.length} sources`} size="small" sx={infoChipSx} />
          <Chip label={`${detail.run.targetRoleIds.length} targets`} size="small" sx={infoChipSx} />
          <Chip label={`${detail.run.contextRoleIds.length} context roles`} size="small" sx={infoChipSx} />
          <Chip label={`updated ${formatDate(detail.run.updatedAt)}`} size="small" sx={neutralChipSx} />
        </Box>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
          Product truth comes from persisted Profile Build run, step, tool, provider, version, head movement, and retention rows.
        </Typography>
      </Stack>
    </Box>
  );
}

// Renders logical build steps derived from persisted step rows.
function renderStepTimeline(steps: TraceConsoleProfileBuildStepView[]): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Run steps
        </Typography>
        <Stack spacing={1.25}>
          {steps.map((step, index) => (
            <Stack key={step.stepName} spacing={0.75} sx={{ borderTop: index === 0 ? 0 : "1px solid rgba(255, 255, 255, 0.08)", pt: index === 0 ? 0 : 1.25 }}>
              <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
                <Stack spacing={0.25}>
                  <Typography sx={{ fontWeight: 900 }}>{step.label}</Typography>
                  <Typography sx={{ color: "text.secondary", lineHeight: 1.55 }}>{step.description}</Typography>
                </Stack>
                <Chip label={step.status} size="small" sx={stepChipSx(step.status)} />
              </Box>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Chip label={step.hasPersistedRow ? "persisted row" : "not persisted"} size="small" sx={neutralChipSx} />
                {step.startedAt === undefined ? null : <Chip label={`started ${formatDate(step.startedAt)}`} size="small" sx={neutralChipSx} />}
                {step.finishedAt === undefined ? null : <Chip label={`finished ${formatDate(step.finishedAt)}`} size="small" sx={neutralChipSx} />}
                <Chip label={`${Object.keys(step.outputSummary).length} output fields`} size="small" sx={infoChipSx} />
              </Box>
              {renderAgentRunSummaryLine(step.outputSummary)}
              {step.errorSummary === undefined ? null : <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>Redacted error: {summaryFieldCount(step.errorSummary)} fields recorded.</Alert>}
            </Stack>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}

// Renders the per-section extraction agent-runtime line (strategy, rounds, stop reason, and the
// distinct-tone fallback/section-status fields) when the step persisted an agentRunSummary. Steps
// without one (skeleton steps, pre-B4 rows) render nothing so the timeline stays unchanged for them.
function renderAgentRunSummaryLine(outputSummary: Record<string, unknown>): ReactNode {
  const summary = selectAgentRunSummary(outputSummary);
  if (summary === undefined) {
    return null;
  }

  const sectionStatus = selectSectionStatus(outputSummary);

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
      <Chip label={summary.strategy} size="small" sx={summary.strategy === "langchain" ? infoChipSx : neutralChipSx} />
      <Chip label={`${summary.rounds} round${summary.rounds === 1 ? "" : "s"}`} size="small" sx={neutralChipSx} />
      <Chip label={`stop: ${summary.stopReason}`} size="small" sx={neutralChipSx} />
      {sectionStatus === undefined ? null : <Chip label={sectionStatus} size="small" sx={sectionStatusChipSx(sectionStatus)} />}
      {summary.fallbackReason === undefined ? null : <Chip label={`fallback: ${summary.fallbackReason}`} size="small" sx={warningChipSx} />}
      {summary.noEvidenceReasonRedactions === undefined ? null : (
        <Chip label={`${summary.noEvidenceReasonRedactions} redactions`} size="small" sx={warningChipSx} />
      )}
    </Box>
  );
}

// Renders five-domain candidate progress without raw source text.
function renderDomainProgress(domainProgress: TraceConsoleProfileBuildDomainProgress[]): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Five-domain progress
        </Typography>
        <Grid container spacing={1.25}>
          {domainProgress.map((domain) => (
            <Grid key={domain.section} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Box sx={nestedPanelSx}>
                <Stack spacing={0.9}>
                  <Box sx={{ alignItems: "center", display: "flex", gap: 1, justifyContent: "space-between" }}>
                    <Typography sx={{ fontWeight: 900 }}>{domain.label}</Typography>
                    <Chip label={domain.status} size="small" sx={infoChipSx} />
                  </Box>
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                    <Chip label={`${domain.candidateCount} candidates`} size="small" sx={neutralChipSx} />
                    <Chip label={`${domain.verifiedCount} verified`} size="small" sx={successChipSx} />
                    <Chip label={`${domain.rejectedCount} rejected`} size="small" sx={domain.rejectedCount > 0 ? warningChipSx : neutralChipSx} />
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
function renderCandidateSummary(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.candidateDetail.summaries.length === 0) {
    return <Box sx={emptyPanelSx}>No candidate verification summaries have been recorded.</Box>;
  }

  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Candidate and rejection summary
        </Typography>
        <ExpandableListSection
          count={detail.candidateDetail.summaries.length}
          dialogTitle="Candidate and rejection summary"
          latest={renderCandidateSummaryCard(detail.candidateDetail.summaries[detail.candidateDetail.summaries.length - 1])}
        >
          <Grid container spacing={1.25}>
            {detail.candidateDetail.summaries.map((summary) => (
              <Grid key={`${summary.targetRoleId ?? "unassigned"}:${summary.section}`} size={{ xs: 12, md: 6 }}>
                {renderCandidateSummaryCard(summary)}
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
  summary: TraceConsoleProfileBuildExplainabilityResponse["candidateDetail"]["summaries"][number] | undefined
): ReactNode {
  if (summary === undefined) {
    return null;
  }

  return (
    <Box sx={nestedPanelSx}>
      <Stack spacing={0.9}>
        <Typography sx={{ fontWeight: 900 }}>{profileDomainDisplayLabel(summary.section)}</Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${summary.totalCount} candidates`} size="small" sx={neutralChipSx} />
          <Chip label={`${summary.acceptedCount} accepted`} size="small" sx={successChipSx} />
          <Chip label={`${summary.rejectedCount} rejected`} size="small" sx={summary.rejectedCount > 0 ? warningChipSx : neutralChipSx} />
        </Box>
        {summary.rejectionReasons.length === 0 ? null : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {summary.rejectionReasons.map((reason) => (
              <Chip key={reason.reason} label={`${reason.reason}: ${reason.count}`} size="small" sx={warningChipSx} />
            ))}
          </Box>
        )}
      </Stack>
    </Box>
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
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Provider/tool calls
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${detail.workflowToolCalls.length} workflow tools`} size="small" sx={neutralChipSx} />
          <Chip label={`${detail.providerTraces.length} provider traces`} size="small" sx={neutralChipSx} />
          <Chip label={`${providerCounts.parsed} parsed`} size="small" sx={successChipSx} />
          <Chip label={`${providerCounts.rejected} rejected`} size="small" sx={providerCounts.rejected > 0 ? warningChipSx : neutralChipSx} />
          <Chip label={`${providerCounts.failed} failed`} size="small" sx={providerCounts.failed > 0 ? errorChipSx : neutralChipSx} />
        </Box>
        {detail.providerTraces.length === 0 ? (
          <Box sx={emptyPanelSx}>No provider traces have been recorded.</Box>
        ) : (
          <ExpandableListSection
            count={detail.providerTraces.length}
            dialogTitle="Provider traces"
            latest={renderProviderTraceRow(detail.providerTraces[detail.providerTraces.length - 1])}
          >
            <Stack spacing={1}>{detail.providerTraces.map((trace) => renderProviderTraceRow(trace))}</Stack>
          </ExpandableListSection>
        )}
        {renderWorkflowToolCalls(detail)}
      </Stack>
    </Box>
  );
}

// Renders the workflow tool-call list split into five per-section groups (folded to observed loop
// order) plus a flat list for the non-section skeleton rows, preserving the read-only presentation.
function renderWorkflowToolCalls(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.workflowToolCalls.length === 0) {
    return <Box sx={emptyPanelSx}>No workflow tool calls have been recorded.</Box>;
  }

  const grouped = groupProfileBuildToolCallsBySection(detail.run.id, detail.workflowToolCalls);

  return (
    <Stack spacing={1}>
      {grouped.sectionGroups.map((group) => (
        <SectionToolCallGroup group={group} key={group.section} />
      ))}
      {grouped.ungrouped.length === 0 ? null : (
        <ExpandableListSection
          count={grouped.ungrouped.length}
          dialogTitle="Workflow tool calls"
          latest={renderWorkflowToolCallRow(grouped.ungrouped[grouped.ungrouped.length - 1])}
        >
          <Stack spacing={1}>{grouped.ungrouped.map((toolCall) => renderWorkflowToolCallRow(toolCall))}</Stack>
        </ExpandableListSection>
      )}
    </Stack>
  );
}

// Renders one collapsible per-section group of extraction toolcalls; folding is view-only state and
// adds no write control, keeping the Trace Console read-only. Defaults to expanded for audit reading.
function SectionToolCallGroup({ group }: { group: ProfileBuildToolCallSectionGroup }): ReactNode {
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
          <Chip label={`${toolCallCount} tool call${toolCallCount === 1 ? "" : "s"}`} size="small" sx={neutralChipSx} />
        </Stack>
        {expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
      </Box>
      <Collapse in={expanded}>
        <Stack spacing={1} sx={{ mt: 1 }}>
          {group.toolCalls.map((toolCall) => renderWorkflowToolCallRow(toolCall))}
        </Stack>
      </Collapse>
    </Box>
  );
}

// Renders one workflow tool call row without adding write actions.
function renderWorkflowToolCallRow(toolCall: TraceConsoleProfileBuildExplainabilityResponse["workflowToolCalls"][number] | undefined): ReactNode {
  if (toolCall === undefined) {
    return null;
  }

  return <TraceRow key={toolCall.id} label={toolCall.toolName} value={`${toolCall.toolKind} / ${toolCall.status} / idempotency ${shortId(toolCall.idempotencyKey)}`} />;
}

// Renders one provider trace row, surfacing the redacted rejection reason when not parsed.
function renderProviderTraceRow(trace: TraceConsoleProfileBuildExplainabilityResponse["providerTraces"][number] | undefined): ReactNode {
  if (trace === undefined) {
    return null;
  }

  return (
    <TraceRow
      key={trace.id}
      label={trace.providerSurfaceId}
      value={trace.parseStatus === "parsed" || trace.rejectionReason === undefined ? trace.parseStatus : `${trace.parseStatus}: ${trace.rejectionReason}`}
    />
  );
}

// Renders merge, version save, head movement, and retention outcomes.
function renderMergeVersionHead(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Merge/version/head
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          <Chip label={`${summaryFieldCount(detail.mergeSummary)} merge fields`} size="small" sx={neutralChipSx} />
          <Chip label={`${detail.versionCommits.length} version commits`} size="small" sx={neutralChipSx} />
          <Chip label={`${detail.headMovements.length} head movements`} size="small" sx={neutralChipSx} />
        </Box>
        {detail.versionCommits.length === 0 ? (
          <Box sx={emptyPanelSx}>No Persona version commit was saved for this run.</Box>
        ) : (
          <ExpandableListSection
            count={detail.versionCommits.length}
            dialogTitle="Persona version commits"
            latest={renderVersionCommitRow(detail.versionCommits[detail.versionCommits.length - 1])}
          >
            <Stack spacing={1}>{detail.versionCommits.map((commit) => renderVersionCommitRow(commit))}</Stack>
          </ExpandableListSection>
        )}
        {detail.headMovements.length === 0 ? null : (
          <Stack spacing={1}>
            {detail.headMovements.map((movement) => (
              <TraceRow key={movement.id} label={movement.reason} value={`${movement.requestedBy} / ${formatDate(movement.createdAt)}`} />
            ))}
          </Stack>
        )}
        {detail.retentionResult === undefined ? (
          <Box sx={emptyPanelSx}>No retention cleanup result has been recorded.</Box>
        ) : (
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            <Chip
              label={`${detail.retentionResult.discardedSourceDocumentIds.length} source${detail.retentionResult.discardedSourceDocumentIds.length === 1 ? "" : "s"} discarded`}
              size="small"
              sx={warningChipSx}
            />
            <Chip label={`${detail.retentionResult.redactedCanonicalMessageCount} canonical messages redacted`} size="small" sx={neutralChipSx} />
          </Box>
        )}
      </Stack>
    </Box>
  );
}

// Renders one version commit row as immutable trace evidence.
function renderVersionCommitRow(commit: TraceConsoleProfileBuildExplainabilityResponse["versionCommits"][number] | undefined): ReactNode {
  if (commit === undefined) {
    return null;
  }

  return <TraceRow key={commit.id} label={`version #${commit.commitNumber}`} value={`${commit.trigger} / ${formatDate(commit.createdAt)}`} />;
}

// Renders investigation-only issues and redacted warnings.
function renderIssuesAndWarnings(detail: TraceConsoleProfileBuildExplainabilityResponse): ReactNode {
  if (detail.issues.length === 0 && detail.run.warnings.length === 0) {
    return null;
  }

  return (
    <Stack spacing={1.25}>
      {detail.issues.length === 0 ? null : (
        <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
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
        <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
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
