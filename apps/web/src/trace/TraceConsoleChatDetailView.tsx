// Client-rendered read-only Persona Chat Trace Console detail view.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import type { TFunction } from "i18next";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  PersonaChatMessage,
  PersonaChatMessageContent,
  PersonaChatModelCallPayloadResponse,
  PersonaChatModelCallRef,
  PersonaChatToolCall,
  PersonaChatTrace,
  TraceConsoleChatDetailResponse
} from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import { AppShell } from "../shell/AppShell";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { PageScrollShell } from "../shell/PageScrollShell";
import { ScrollFillPane } from "../shell/ScrollFillPane";
import {
  getTraceConsoleChatModelCallPayload,
  getTraceConsoleChatModelCalls,
  type TraceConsoleChatDetailState,
  type TraceConsoleUnavailableState
} from "./trace-console-client";
import { formatModelCallTokenUsage, modelCallPayloadTexts } from "./model-call-format";

interface TraceConsoleChatDetailViewProps {
  detailLevel: "message" | "session";
  sessionId: string;
  state: TraceConsoleChatDetailState;
  userMessageId?: string;
  workspaceId: string;
}

interface StatusProof {
  finalToolCallName: string | undefined;
  finalToolIndex: number;
  savedReplyStatus: string | undefined;
  statusBeforeFinal: boolean;
  statusToolIndex: number;
  statusToolOutput: string | undefined;
  traceReplyStatus: string | undefined;
}

// Renders session-level or message-level Persona Chat trace detail.
export function TraceConsoleChatDetailView({
  detailLevel,
  sessionId,
  state,
  userMessageId,
  workspaceId
}: TraceConsoleChatDetailViewProps): ReactNode {
  const { t } = useTranslation("trace");
  const pageTitle = detailLevel === "message" ? t("chatDetail.titleMessage") : t("chatDetail.titleConversation");

  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <PageScrollShell
        header={
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.75}>
              <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
                {pageTitle}
              </Typography>
              <Typography sx={{ color: "text.secondary", lineHeight: 1.65, maxWidth: 820 }}>
                {t("chatDetail.subtitle")}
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
        screenLabel={pageTitle}
      >
        {state.status === "ready"
          ? renderReadyDetail(t, state.data, {
              detailLevel,
              sessionId,
              workspaceId,
              ...(userMessageId === undefined ? {} : { userMessageId })
            })
          : renderUnavailableDetail(t, state)}
      </PageScrollShell>
    </AppShell>
  );
}

// Renders the loaded trace detail state.
function renderReadyDetail(
  t: TFunction<"trace">,
  data: TraceConsoleChatDetailResponse,
  context: { detailLevel: "message" | "session"; sessionId: string; userMessageId?: string; workspaceId: string }
): ReactNode {
  const selectedTrace = selectTrace(data.traces, context.userMessageId);
  const userMessage = selectUserMessage(data.messages, context.userMessageId);
  const personaMessage = selectPersonaMessage(data.messages);
  const proof = buildStatusProof(data.toolCalls, selectedTrace, personaMessage);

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
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 6 }}>
            {renderMessagePanel(t, t("chatDetail.message.userTitle"), userMessage)}
          </Grid>
          <Grid size={{ xs: 12, lg: 6 }}>
            {renderMessagePanel(t, t("chatDetail.message.personaTitle"), personaMessage)}
          </Grid>
        </Grid>
        {renderToolCalls(t, data.toolCalls)}
        {renderRetrievalLoop(t, data.messages)}
        <ChatModelCallsPanel
          sessionId={context.sessionId}
          userMessageIds={selectModelCallUserMessageIds(data.messages, context.userMessageId)}
          workspaceId={context.workspaceId}
        />
      </ScrollFillPane>
      <ScrollFillPane as="stack" fillMode="maxHeight" spacing={2} sticky sx={{ maxHeight: "100%", overflowY: "auto", pr: 0.5 }}>
        {renderSessionSummary(t, data, context.detailLevel)}
        {renderProofPanel(t, proof, data.replyStatusAudit)}
        {renderTraceFacts(t, selectedTrace)}
        {renderIssues(t, data.issues)}
      </ScrollFillPane>
    </Box>
  );
}

// Renders a typed unavailable state.
function renderUnavailableDetail(t: TFunction<"trace">, state: TraceConsoleUnavailableState): ReactNode {
  return (
    <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2, mt: 3 }}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>{t("chatDetail.unavailableTitle")}</Typography>
        <Typography>{state.message}</Typography>
        {state.statusCode === undefined ? null : <Typography>{t("common.statusLine", { code: state.statusCode })}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders high-level conversation metadata and counts.
function renderSessionSummary(t: TFunction<"trace">, data: TraceConsoleChatDetailResponse, detailLevel: "message" | "session"): ReactNode {
  const fallbackTraceCount = data.traces.filter((trace) => trace.fallbackReason !== undefined && trace.fallbackReason !== null).length;
  const fallbackRate = data.traces.length === 0 ? "0%" : `${Math.round((fallbackTraceCount / data.traces.length) * 100)}%`;

  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.4}>
        <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5}>
            <Typography component="h2" sx={panelEyebrowSx}>
              {t("chatDetail.summary.heading")}
            </Typography>
            <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
              {t("chatDetail.summary.description")}
            </Typography>
          </Stack>
          <Chip
            label={detailLevel === "message" ? t("chatDetail.summary.chipMessageDetail") : t("chatDetail.summary.chipConversationDetail")}
            size="small"
            sx={neutralChipSx}
          />
        </Box>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label={t("chatDetail.summary.messages", { count: data.messages.length })} size="small" sx={infoChipSx} />
          <Chip label={t("chatDetail.summary.toolCalls", { count: data.toolCalls.length })} size="small" sx={infoChipSx} />
          <Chip label={t("chatDetail.summary.traces", { count: data.traces.length })} size="small" sx={infoChipSx} />
          <Chip label={t("chatDetail.summary.fallbackRate", { rate: fallbackRate })} size="small" sx={fallbackTraceCount === 0 ? successChipSx : warningChipSx} />
          <Chip label={data.session.status} size="small" sx={successChipSx} />
        </Box>
        <Stack spacing={0.75}>
          <Typography sx={{ fontWeight: 900 }}>{t("chatDetail.summary.identifiersTitle")}</Typography>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip label={t("chatDetail.summary.conversationId", { id: shortId(data.session.id) })} size="small" sx={neutralChipSx} />
            <Chip label={t("chatDetail.summary.targetId", { id: shortId(data.session.targetRoleId) })} size="small" sx={neutralChipSx} />
            {data.session.defaultCommitId === undefined ? null : (
              <Chip label={t("chatDetail.summary.commitId", { id: shortId(data.session.defaultCommitId) })} size="small" sx={neutralChipSx} />
            )}
          </Box>
        </Stack>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label={t("chatDetail.summary.readOnly")} size="small" sx={infoChipSx} />
          <Chip label={t("chatDetail.summary.textRedacted")} size="small" sx={warningChipSx} />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders the reply-status order and equality proof.
function renderProofPanel(t: TFunction<"trace">, proof: StatusProof, audit: TraceConsoleChatDetailResponse["replyStatusAudit"]): ReactNode {
  const statusesMatch =
    proof.statusToolOutput !== undefined &&
    proof.savedReplyStatus !== undefined &&
    proof.traceReplyStatus !== undefined &&
    proof.statusToolOutput === proof.savedReplyStatus &&
    proof.statusToolOutput === proof.traceReplyStatus;

  return (
    <Box sx={{ ...glassPanelSx, borderColor: "rgba(34, 197, 94, 0.28)" }}>
      <Stack spacing={1.4}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("chatDetail.proof.heading")}
        </Typography>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip
            icon={proof.statusBeforeFinal ? <CheckCircleIcon /> : <WarningAmberIcon />}
            label={proof.statusBeforeFinal ? t("chatDetail.proof.statusBeforeFinal") : t("chatDetail.proof.statusOrderIncomplete")}
            size="small"
            sx={proof.statusBeforeFinal ? successChipSx : errorChipSx}
          />
          <Chip
            icon={statusesMatch ? <CheckCircleIcon /> : <WarningAmberIcon />}
            label={statusesMatch ? t("chatDetail.proof.savedMatches") : t("chatDetail.proof.savedNeedsReview")}
            size="small"
            sx={statusesMatch ? successChipSx : warningChipSx}
          />
          <Chip label={t("chatDetail.proof.statusToolCalls", { count: audit.statusToolCallCount })} size="small" sx={neutralChipSx} />
          <Chip label={t("chatDetail.proof.personaReplies", { count: audit.personaMessageCount })} size="small" sx={neutralChipSx} />
        </Box>
        <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
          <TraceFact label={t("chatDetail.proof.statusToolOutputLabel")} value={proof.statusToolOutput ?? t("common.notRecorded")} />
          <TraceFact label={t("chatDetail.proof.traceReplyStatusLabel")} value={proof.traceReplyStatus ?? t("common.notRecorded")} />
          <TraceFact label={t("chatDetail.proof.savedReplyStatusLabel")} value={proof.savedReplyStatus ?? t("common.notRecorded")} />
          <TraceFact
            label={t("chatDetail.proof.orderedToolCallsLabel")}
            value={t("chatDetail.proof.orderedToolCallsValue", {
              statusIndex: formatIndex(t, proof.statusToolIndex),
              finalName: proof.finalToolCallName ?? t("chatDetail.proof.finalResponseFallback"),
              finalIndex: formatIndex(t, proof.finalToolIndex)
            })}
          />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders one chat message card.
function renderMessagePanel(t: TFunction<"trace">, title: string, message: PersonaChatMessage | undefined): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, height: "100%" }}>
      <Stack spacing={1}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {title}
        </Typography>
        {message === undefined ? (
          <Box sx={emptyPanelSx}>{t("chatDetail.message.noRow")}</Box>
        ) : (
          <>
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
              <Chip label={shortId(message.id)} size="small" sx={neutralChipSx} />
              <Chip label={message.sender} size="small" sx={infoChipSx} />
              {message.replyStatus === undefined ? null : <Chip label={message.replyStatus} size="small" sx={successChipSx} />}
            </Box>
            <Typography sx={{ color: "text.secondary" }}>{formatLocalDateTime(message.createdAt, undefined, "short")}</Typography>
            <Box sx={emptyPanelSx}>{t("chatDetail.message.rowRecorded", { title })}</Box>
          </>
        )}
      </Stack>
    </Box>
  );
}

// Renders trace ids and persisted evidence refs for the selected message/session.
function renderTraceFacts(t: TFunction<"trace">, trace: PersonaChatTrace | undefined): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.3}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("chatDetail.traceFacts.heading")}
        </Typography>
        {trace === undefined ? (
          <Box sx={emptyPanelSx}>{t("chatDetail.traceFacts.noRow")}</Box>
        ) : (
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.targetRolesLabel")} value={t("chatDetail.traceFacts.targetRolesValue", { count: trace.targetRoleIds.length })} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.personaCommitsLabel")} value={t("chatDetail.traceFacts.personaCommitsValue", { count: trace.usedPersonaCommitIds.length })} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact
                label={t("chatDetail.traceFacts.profileBlocksLabel")}
                value={t(
                  trace.usedProfileBlockIds.length === 1 ? "chatDetail.traceFacts.profileBlocksValueOne" : "chatDetail.traceFacts.profileBlocksValueOther",
                  { count: trace.usedProfileBlockIds.length }
                )}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.toolOrderLabel")} value={t("chatDetail.traceFacts.toolOrderValue", { count: trace.toolCallTraceIds.length })} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.strategyLabel")} value={trace.strategy ?? t("common.notRecorded")} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.roundsLabel")} value={trace.rounds === undefined ? t("common.notRecorded") : String(trace.rounds)} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.stopReasonLabel")} value={trace.stopReason ?? t("common.notRecorded")} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label={t("chatDetail.traceFacts.fallbackReasonLabel")} value={trace.fallbackReason ?? t("common.none")} />
            </Grid>
          </Grid>
        )}
      </Stack>
    </Box>
  );
}

// Renders ordered tool call rows with bounded summaries.
function renderToolCalls(t: TFunction<"trace">, toolCalls: PersonaChatToolCall[]): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("chatDetail.toolCalls.heading")}
        </Typography>
        {toolCalls.length === 0 ? (
          <Box sx={emptyPanelSx}>{t("chatDetail.toolCalls.empty")}</Box>
        ) : (
          <BoundedScrollPane dataTestId="trace-chat-tool-call-list" maxHeight={480}>
            <Stack spacing={1.25}>{toolCalls.map((toolCall, index) => renderToolCall(t, toolCall, index))}</Stack>
          </BoundedScrollPane>
        )}
      </Stack>
    </Box>
  );
}

// Renders one ordered tool call row.
function renderToolCall(t: TFunction<"trace">, toolCall: PersonaChatToolCall, index: number): ReactNode {
  return (
    <Stack key={toolCall.id} spacing={0.8} sx={{ borderTop: index === 0 ? 0 : "1px solid rgba(255, 255, 255, 0.08)", pt: index === 0 ? 0 : 1.25 }}>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip label={`#${index + 1}`} size="small" sx={neutralChipSx} />
        <Typography sx={{ fontWeight: 800 }}>{toolCall.toolName}</Typography>
        <Chip label={toolCall.toolKind} size="small" sx={infoChipSx} />
        <Chip label={toolCall.status} size="small" sx={toolCall.status === "succeeded" ? successChipSx : warningChipSx} />
      </Box>
      <Typography sx={{ color: "text.secondary" }}>{formatLocalDateTime(toolCall.createdAt, undefined, "short")}</Typography>
      <Grid container spacing={1.2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <SummaryBox label={t("chatDetail.toolCalls.inputSummary")} value={toolCall.inputSummary} />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <SummaryBox label={t("chatDetail.toolCalls.outputSummary")} value={toolCall.outputSummary} />
        </Grid>
      </Grid>
    </Stack>
  );
}

// Renders the retrieval-loop intermediate turns (084 §7): every trace-channel message row for the
// selected scope, in turn order. tool_use rows show the requested tool names + arg counts; tool_result
// rows show the full structured summary as chips. All copy is t()-driven and raw arg/query values stay
// redacted (presence only) to match this read-only audit surface.
function renderRetrievalLoop(t: TFunction<"trace">, messages: PersonaChatMessage[]): ReactNode {
  const loopMessages = messages.filter((message) => message.channel === "trace");

  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {t("chatDetail.loop.heading")}
        </Typography>
        {loopMessages.length === 0 ? (
          <Box sx={emptyPanelSx}>{t("chatDetail.loop.empty")}</Box>
        ) : (
          <BoundedScrollPane dataTestId="trace-chat-loop-list" maxHeight={480}>
            <Stack spacing={1.25}>{loopMessages.map((message, index) => renderLoopMessage(t, message, index))}</Stack>
          </BoundedScrollPane>
        )}
      </Stack>
    </Box>
  );
}

// Renders one retrieval-loop trace row, titled by its content kind.
function renderLoopMessage(t: TFunction<"trace">, message: PersonaChatMessage, index: number): ReactNode {
  const title = message.content.kind === "tool_result" ? t("chatDetail.loop.toolResult") : t("chatDetail.loop.toolUse");

  return (
    <Stack key={message.id} spacing={0.8} sx={{ borderTop: index === 0 ? 0 : "1px solid rgba(255, 255, 255, 0.08)", pt: index === 0 ? 0 : 1.25 }}>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip label={`#${index + 1}`} size="small" sx={neutralChipSx} />
        <Typography sx={{ fontWeight: 800 }}>{title}</Typography>
      </Box>
      <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>{renderLoopChips(t, message.content)}</Box>
    </Stack>
  );
}

// Renders the structured summary chips for one trace row (arg/query values redacted to presence).
function renderLoopChips(t: TFunction<"trace">, content: PersonaChatMessageContent): ReactNode {
  if (content.kind === "tool_use") {
    return content.toolCalls.map((toolCall) => {
      const argCount = Object.keys(toolCall.args).length;

      return (
        <Box key={toolCall.toolCallId} sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label={toolCall.toolName} size="small" sx={infoChipSx} />
          <Chip label={t(argCount === 1 ? "chatDetail.loop.argCountOne" : "chatDetail.loop.argCountOther", { count: argCount })} size="small" sx={neutralChipSx} />
        </Box>
      );
    });
  }
  if (content.kind === "tool_result") {
    const summary = content.summary;
    const blockCount = summary.profileBlockIds.length;

    return (
      <>
        <Chip label={content.toolName} size="small" sx={infoChipSx} />
        <Chip label={content.status} size="small" sx={content.status === "succeeded" ? successChipSx : warningChipSx} />
        <Chip label={t(blockCount === 1 ? "chatDetail.loop.blocksOne" : "chatDetail.loop.blocksOther", { count: blockCount })} size="small" sx={neutralChipSx} />
        {summary.section === undefined ? null : <Chip label={t("chatDetail.loop.section", { value: summary.section })} size="small" sx={neutralChipSx} />}
        {summary.query === undefined ? null : <Chip label={t("chatDetail.loop.query")} size="small" sx={neutralChipSx} />}
        {summary.emptySection === true ? <Chip label={t("chatDetail.loop.emptySection")} size="small" sx={warningChipSx} /> : null}
        {summary.outputLength === undefined ? null : (
          <Chip label={t("chatDetail.loop.outputLength", { count: summary.outputLength })} size="small" sx={neutralChipSx} />
        )}
      </>
    );
  }

  return null;
}

// Renders trace issues for the current chat scope.
function renderIssues(t: TFunction<"trace">, issues: TraceConsoleChatDetailResponse["issues"]): ReactNode {
  if (issues.length === 0) {
    return null;
  }

  return (
    <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
      <Stack spacing={0.8}>
        <Typography sx={{ fontWeight: 800 }}>{t("chatDetail.issues.heading")}</Typography>
        {issues.map((issue) => (
          <Typography key={issue.id}>{t("common.codeMessage", { code: issue.issueCode, message: issue.message })}</Typography>
        ))}
      </Stack>
    </Alert>
  );
}

interface ModelCallEntry {
  userMessageId: string;
  ref: PersonaChatModelCallRef;
}

// Client-fetched 087-A provider model-call panel: lists every provider call attributed to this chat turn
// (retrieval-loop rounds then the final reply) with latency / token / timestamp metadata, and lazily loads
// the redacted prompt + output payload blob when a row is expanded. Fetching is client-side so the payload
// stays out of the server-rendered detail response; the gate (PERSONA_PROVIDER_TRACE) may leave this empty.
function ChatModelCallsPanel({
  sessionId,
  userMessageIds,
  workspaceId
}: {
  sessionId: string;
  userMessageIds: string[];
  workspaceId: string;
}): ReactNode {
  const { t } = useTranslation("trace");
  const idsKey = useMemo(() => userMessageIds.join(","), [userMessageIds]);
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; calls: ModelCallEntry[]; message?: string }>({
    status: "loading",
    calls: []
  });

  useEffect(() => {
    const ids = idsKey.length === 0 ? [] : idsKey.split(",");
    if (ids.length === 0) {
      setState({ status: "ready", calls: [] });
      return;
    }
    let cancelled = false;
    setState({ status: "loading", calls: [] });
    void (async () => {
      const results = await Promise.all(ids.map((userMessageId) => getTraceConsoleChatModelCalls(workspaceId, sessionId, userMessageId)));
      if (cancelled) {
        return;
      }
      const calls: ModelCallEntry[] = [];
      results.forEach((result, index) => {
        if (result.status === "ready") {
          const userMessageId = ids[index] ?? "";
          result.data.modelCalls.forEach((ref) => calls.push({ userMessageId, ref }));
        }
      });
      calls.sort(compareModelCallEntries);
      const firstFailure = results.find((result) => result.status === "unavailable");
      if (calls.length === 0 && firstFailure !== undefined && firstFailure.status === "unavailable") {
        setState({ status: "error", calls: [], message: firstFailure.message });
        return;
      }
      setState({ status: "ready", calls });
    })();

    return () => {
      cancelled = true;
    };
  }, [idsKey, sessionId, workspaceId]);

  return (
    <Box data-testid="trace-chat-model-calls" sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Stack spacing={0.5}>
          <Typography component="h2" sx={panelEyebrowSx}>
            {t("chatDetail.modelCalls.heading")}
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>{t("chatDetail.modelCalls.description")}</Typography>
        </Stack>
        {state.status === "loading" ? (
          <Box sx={{ alignItems: "center", display: "flex", gap: 1, ...emptyPanelSx }}>
            <CircularProgress size={16} />
            <span>{t("chatDetail.modelCalls.loading")}</span>
          </Box>
        ) : state.status === "error" ? (
          <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.error", { message: state.message ?? "" })}</Box>
        ) : state.calls.length === 0 ? (
          <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.empty")}</Box>
        ) : (
          <BoundedScrollPane dataTestId="trace-chat-model-call-list" maxHeight={520}>
            <Stack spacing={1.25}>
              {state.calls.map((entry, index) => (
                <ChatModelCallRow entry={entry} index={index} key={entry.ref.id} sessionId={sessionId} t={t} workspaceId={workspaceId} />
              ))}
            </Stack>
          </BoundedScrollPane>
        )}
      </Stack>
    </Box>
  );
}

// Renders one provider model-call row with lazily-loaded payload (prompt + output). The metadata (kind,
// status, latency, tokens incl. reasoning, timestamp) comes from the reference row; expanding fetches the
// blob once and caches it for the row's lifetime.
function ChatModelCallRow({
  entry,
  index,
  sessionId,
  t,
  workspaceId
}: {
  entry: ModelCallEntry;
  index: number;
  sessionId: string;
  t: TFunction<"trace">;
  workspaceId: string;
}): ReactNode {
  const { ref } = entry;
  const [expanded, setExpanded] = useState(false);
  const [payloadState, setPayloadState] = useState<{ status: "idle" | "loading" | "ready" | "error"; data?: PersonaChatModelCallPayloadResponse; message?: string }>({
    status: "idle"
  });
  const usage = useMemo(() => formatModelCallTokenUsage(ref.tokenUsage), [ref.tokenUsage]);

  const toggle = (): void => {
    const next = !expanded;
    setExpanded(next);
    if (next && payloadState.status === "idle") {
      setPayloadState({ status: "loading" });
      void (async () => {
        const result = await getTraceConsoleChatModelCallPayload(workspaceId, sessionId, entry.userMessageId, ref.id);
        if (result.status === "ready") {
          setPayloadState({ status: "ready", data: result.data });
        } else {
          setPayloadState({ status: "error", message: result.message });
        }
      })();
    }
  };

  const regionId = `trace-model-call-${ref.id}`;

  return (
    <Stack spacing={0.8} sx={{ borderTop: index === 0 ? 0 : "1px solid rgba(255, 255, 255, 0.08)", pt: index === 0 ? 0 : 1.25 }}>
      <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 1 }}>
        <Chip label={`#${ref.callSeq}`} size="small" sx={neutralChipSx} />
        <Typography sx={{ fontWeight: 800 }}>{t(`chatDetail.modelCalls.kind.${ref.callKind}`)}</Typography>
        <Chip label={ref.status} size="small" sx={ref.status === "succeeded" ? successChipSx : errorChipSx} />
        <Chip label={t("chatDetail.modelCalls.latency", { count: ref.latencyMs })} size="small" sx={infoChipSx} />
        {ref.reasoningEffort === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.reasoningEffort", { value: ref.reasoningEffort })} size="small" sx={neutralChipSx} />
        )}
        {ref.thinkingType === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.thinking", { value: ref.thinkingType })} size="small" sx={neutralChipSx} />
        )}
      </Box>
      <Typography sx={{ color: "text.secondary" }}>
        {t("chatDetail.modelCalls.timestamp", { value: formatLocalDateTime(ref.createdAt, undefined, "short") })}
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {usage.promptTokens === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.tokens.prompt", { count: usage.promptTokens })} size="small" sx={neutralChipSx} />
        )}
        {usage.completionTokens === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.tokens.completion", { count: usage.completionTokens })} size="small" sx={neutralChipSx} />
        )}
        {usage.reasoningTokens === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.tokens.reasoning", { count: usage.reasoningTokens })} size="small" sx={warningChipSx} />
        )}
        {usage.totalTokens === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.tokens.total", { count: usage.totalTokens })} size="small" sx={infoChipSx} />
        )}
        {ref.tokenUsage === undefined ? <Chip label={t("chatDetail.modelCalls.tokens.none")} size="small" sx={neutralChipSx} /> : null}
      </Box>
      <Button
        aria-controls={regionId}
        aria-expanded={expanded}
        data-testid="trace-model-call-expand"
        onClick={toggle}
        size="small"
        startIcon={expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
        sx={{ alignSelf: "flex-start", color: "#67e8f9", fontSize: "0.72rem", fontWeight: 800 }}
        variant="text"
      >
        {expanded ? t("chatDetail.modelCalls.collapsePayload") : t("chatDetail.modelCalls.expandPayload")}
      </Button>
      <Collapse in={expanded}>
        <Box id={regionId} sx={{ pt: 0.5 }}>
          {payloadState.status === "loading" ? (
            <Box sx={{ alignItems: "center", display: "flex", gap: 1, ...emptyPanelSx }}>
              <CircularProgress size={16} />
              <span>{t("chatDetail.modelCalls.payloadLoading")}</span>
            </Box>
          ) : payloadState.status === "error" ? (
            <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.error", { message: payloadState.message ?? "" })}</Box>
          ) : payloadState.status === "ready" ? (
            renderModelCallPayload(t, payloadState.data)
          ) : null}
        </Box>
      </Collapse>
    </Stack>
  );
}

// Renders the lazily-loaded model-call payload (prompt + output) or the graceful payload-missing note.
function renderModelCallPayload(t: TFunction<"trace">, payload: PersonaChatModelCallPayloadResponse | undefined): ReactNode {
  if (payload === undefined || payload.payload === null) {
    return <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.payloadMissing")}</Box>;
  }
  const texts = modelCallPayloadTexts(payload.payload);

  return (
    <Stack spacing={1}>
      <ModelCallTextBlock
        dataTestId="trace-model-call-prompt"
        label={t("chatDetail.modelCalls.promptLabel")}
        truncated={texts.promptTruncated}
        truncatedNote={t("chatDetail.modelCalls.truncated")}
        value={texts.prompt}
      />
      {texts.output === undefined ? null : (
        <ModelCallTextBlock
          dataTestId="trace-model-call-output"
          label={t("chatDetail.modelCalls.outputLabel")}
          truncated={texts.outputTruncated}
          truncatedNote={t("chatDetail.modelCalls.truncated")}
          value={texts.output}
        />
      )}
      {texts.error === undefined ? null : (
        <ModelCallTextBlock label={t("chatDetail.modelCalls.errorLabel")} truncated={false} truncatedNote="" value={texts.error} />
      )}
    </Stack>
  );
}

// Renders one labelled monospace text block for a prompt or output payload.
function ModelCallTextBlock({
  dataTestId,
  label,
  truncated,
  truncatedNote,
  value
}: {
  dataTestId?: string;
  label: string;
  truncated: boolean;
  truncatedNote: string;
  value: string;
}): ReactNode {
  return (
    <Box sx={{ background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: 1.25, p: 1 }}>
      <Typography sx={{ color: "text.secondary", fontSize: "0.85rem", fontWeight: 800 }}>{label}</Typography>
      <Typography
        component="pre"
        {...(dataTestId === undefined ? {} : { "data-testid": dataTestId })}
        sx={{ fontFamily: "monospace", fontSize: "0.78rem", m: 0, maxHeight: 240, overflow: "auto", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}
      >
        {value}
      </Typography>
      {truncated ? <Typography sx={{ color: "#fcd34d", fontSize: "0.72rem", mt: 0.5 }}>{truncatedNote}</Typography> : null}
    </Box>
  );
}

// Collects the user-message ids whose model calls should be shown: the single message in a message-level
// view, or every user message in a session-level view (each turn owns its own model-call refs).
function selectModelCallUserMessageIds(messages: PersonaChatMessage[], userMessageId: string | undefined): string[] {
  if (userMessageId !== undefined) {
    return [userMessageId];
  }

  return messages.filter((message) => message.sender === "user").map((message) => message.id);
}

// Orders model-call entries by turn (createdAt) then call sequence so retrieval rounds precede the reply.
function compareModelCallEntries(left: ModelCallEntry, right: ModelCallEntry): number {
  const timeDelta = new Date(left.ref.createdAt).getTime() - new Date(right.ref.createdAt).getTime();
  if (timeDelta !== 0) {
    return timeDelta;
  }

  return left.ref.callSeq - right.ref.callSeq;
}

// Renders a named summary object as bounded JSON text.
function SummaryBox({ label, value }: { label: string; value: Record<string, unknown> }): ReactNode {
  return (
    <Box sx={{ background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.08)", borderRadius: 1.25, p: 1 }}>
      <Typography sx={{ color: "text.secondary", fontSize: "0.85rem", fontWeight: 800 }}>{label}</Typography>
      <Typography component="pre" sx={{ fontFamily: "monospace", fontSize: "0.8rem", m: 0, overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
        {summarizeRecord(value)}
      </Typography>
    </Box>
  );
}

// Renders one trace fact without exposing raw ids as primary UI copy.
function TraceFact({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Stack spacing={0.6} sx={{ background: "rgba(255, 255, 255, 0.025)", border: "1px solid rgba(255, 255, 255, 0.07)", borderRadius: 1.25, p: 1.1 }}>
      <Typography sx={{ color: "#8a93a8", fontSize: "0.7rem", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</Typography>
      <Typography sx={{ color: "#F5F7FB", fontWeight: 800, overflowWrap: "anywhere" }}>{value}</Typography>
    </Stack>
  );
}

// Selects the trace for a message detail or the first session trace.
function selectTrace(traces: PersonaChatTrace[], userMessageId: string | undefined): PersonaChatTrace | undefined {
  if (userMessageId === undefined) {
    return traces[0];
  }

  return traces.find((trace) => trace.userMessageId === userMessageId);
}

// Selects the user message for a message detail or the first session user message.
function selectUserMessage(messages: PersonaChatMessage[], userMessageId: string | undefined): PersonaChatMessage | undefined {
  if (userMessageId === undefined) {
    return messages.find((message) => message.sender === "user");
  }

  return messages.find((message) => message.id === userMessageId && message.sender === "user");
}

// Selects the persona (assistant) chat reply from a detail response.
function selectPersonaMessage(messages: PersonaChatMessage[]): PersonaChatMessage | undefined {
  return messages.find((message) => message.sender === "assistant" && message.channel === "chat");
}

// Builds the visible status proof from tool calls, trace row, and saved reply.
function buildStatusProof(
  toolCalls: PersonaChatToolCall[],
  trace: PersonaChatTrace | undefined,
  personaMessage: PersonaChatMessage | undefined
): StatusProof {
  const statusToolIndex = toolCalls.findIndex((toolCall) => toolCall.toolName === "assess_persona_reply_status");
  const finalToolIndex = toolCalls.findIndex(isFinalResponseToolCall);
  const statusToolCall = statusToolIndex === -1 ? undefined : toolCalls[statusToolIndex];
  const finalToolCall = finalToolIndex === -1 ? undefined : toolCalls[finalToolIndex];

  return {
    finalToolCallName: finalToolCall?.toolName,
    finalToolIndex,
    savedReplyStatus: personaMessage?.replyStatus,
    statusBeforeFinal: statusToolIndex !== -1 && finalToolIndex !== -1 && statusToolIndex < finalToolIndex,
    statusToolIndex,
    statusToolOutput: readSummaryStatus(statusToolCall?.outputSummary),
    traceReplyStatus: trace?.replyStatus
  };
}

// Detects the final Persona reply provider/tool summary row.
function isFinalResponseToolCall(toolCall: PersonaChatToolCall): boolean {
  return toolCall.toolName === "generate_persona_reply" || toolCall.toolName === "persona.reply.generate.v1";
}

// Reads a reply status value from a tool-call summary object.
function readSummaryStatus(summary: Record<string, unknown> | undefined): string | undefined {
  const status = summary?.status ?? summary?.replyStatus;

  return typeof status === "string" ? status : undefined;
}

// Formats a zero-based index for UI proof text.
function formatIndex(t: TFunction<"trace">, index: number): string {
  return index === -1 ? t("chatDetail.proof.indexMissing") : String(index + 1);
}

// Shortens stable ids for secondary metadata chips.
function shortId(value: string): string {
  return value.length > 14 ? `${value.slice(0, 10)}...` : value;
}

// Serializes bounded summary records without exposing unbounded payload text.
function summarizeRecord(value: Record<string, unknown>): string {
  const serialized = JSON.stringify(redactTraceSummary(value), null, 2);

  return serialized.length > 1200 ? `${serialized.slice(0, 1200)}...` : serialized;
}

// Redacts raw ids and nested text-like payloads from visible trace summaries.
function redactTraceSummary(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) {
    return isIdLikeKey(key) ? `${value.length} id${value.length === 1 ? "" : "s"} recorded` : value.map((item) => redactTraceSummary(item, key));
  }

  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([entryKey, entryValue]) => [entryKey, redactTraceSummary(entryValue, entryKey)]));
  }

  if (typeof value === "string" && isIdLikeKey(key)) {
    return "id recorded";
  }

  if (typeof value === "string" && isTextPayloadKey(key)) {
    return "redacted";
  }

  return value;
}

// Detects id-bearing summary keys that should not expose raw values in UI summaries.
function isIdLikeKey(key: string): boolean {
  const normalizedKey = key.toLowerCase();

  return normalizedKey === "id" || normalizedKey.endsWith("id") || normalizedKey.endsWith("ids");
}

// Detects text-bearing summary keys that may contain raw conversation or provider text.
function isTextPayloadKey(key: string): boolean {
  const normalizedKey = key.toLowerCase();

  return normalizedKey.includes("text") || normalizedKey.includes("message") || normalizedKey.includes("prompt");
}

const glassPanelSx = {
  backdropFilter: "blur(18px)",
  background: "rgba(12, 16, 32, 0.72)",
  border: "1px solid rgba(245, 158, 11, 0.22)",
  borderRadius: "16px",
  boxShadow: "0 24px 60px rgba(0, 0, 0, 0.34)",
  p: { xs: 2.25, md: 2.75 }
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
