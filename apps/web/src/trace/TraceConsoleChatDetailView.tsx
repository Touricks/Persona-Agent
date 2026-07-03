// Client-rendered read-only Persona Chat Trace Console detail view.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  Alert,
  Box,
  Button,
  Chip,
  Grid,
  Stack,
  Typography
} from "@mui/material";
import Link from "next/link";
import type { ReactNode } from "react";
import type {
  PersonaChatMessage,
  PersonaChatToolCall,
  PersonaChatTrace,
  TraceConsoleChatDetailResponse
} from "@persona-memory/contracts";

import { AppShell } from "../shell/AppShell";
import type { TraceConsoleChatDetailState, TraceConsoleUnavailableState } from "./trace-console-client";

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
  return (
    <AppShell activeRoute="trace" workspaceId={workspaceId}>
      <Box
        data-screen-label={detailLevel === "message" ? "Persona Chat Message Trace" : "Persona Chat Conversation Trace"}
        sx={{
          display: "flex",
          flexDirection: "column",
          height: { xs: "auto", lg: "100%" },
          maxWidth: 1180,
          minHeight: 0,
          overflow: { xs: "visible", lg: "hidden" }
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "row", flexShrink: 0, flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.75}>
            <Typography component="h1" sx={{ letterSpacing: 0 }} variant="h1">
              {detailLevel === "message" ? "Persona Chat Message Trace" : "Persona Chat Conversation Trace"}
            </Typography>
            <Typography sx={{ color: "text.secondary", lineHeight: 1.65, maxWidth: 820 }}>
              Read-only audit of role resolution, profile retrieval, reply-status assessment, final response, and saved chat state.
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

        <Box sx={{ flex: { lg: 1 }, minHeight: 0, mt: 2, overflow: { xs: "visible", lg: "hidden" } }}>
          {state.status === "ready"
            ? renderReadyDetail(state.data, {
                detailLevel,
                sessionId,
                workspaceId,
                ...(userMessageId === undefined ? {} : { userMessageId })
              })
            : renderUnavailableDetail(state)}
        </Box>
      </Box>
    </AppShell>
  );
}

// Renders the loaded trace detail state.
function renderReadyDetail(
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
      <Stack spacing={2} sx={{ maxHeight: { lg: "100%" }, minHeight: 0, overflowY: { lg: "auto" }, pr: 0.5 }}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, lg: 6 }}>
            {renderMessagePanel("User message", userMessage)}
          </Grid>
          <Grid size={{ xs: 12, lg: 6 }}>
            {renderMessagePanel("Persona Agent reply", personaMessage)}
          </Grid>
        </Grid>
        {renderToolCalls(data.toolCalls)}
      </Stack>
      <Stack spacing={2} sx={{ alignSelf: "start", maxHeight: "100%", minHeight: 0, overflowY: "auto", position: { lg: "sticky" }, pr: 0.5, top: 0 }}>
        {renderSessionSummary(data, context.detailLevel)}
        {renderProofPanel(proof, data.replyStatusAudit)}
        {renderTraceFacts(selectedTrace)}
        {renderIssues(data.issues)}
      </Stack>
    </Box>
  );
}

// Renders a typed unavailable state.
function renderUnavailableDetail(state: TraceConsoleUnavailableState): ReactNode {
  return (
    <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2, mt: 3 }}>
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>Trace detail unavailable</Typography>
        <Typography>{state.message}</Typography>
        {state.statusCode === undefined ? null : <Typography>Status {state.statusCode}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders high-level conversation metadata and counts.
function renderSessionSummary(data: TraceConsoleChatDetailResponse, detailLevel: "message" | "session"): ReactNode {
  const fallbackTraceCount = data.traces.filter((trace) => trace.fallbackReason !== undefined && trace.fallbackReason !== null).length;
  const fallbackRate = data.traces.length === 0 ? "0%" : `${Math.round((fallbackTraceCount / data.traces.length) * 100)}%`;

  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.4}>
        <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.5}>
            <Typography component="h2" sx={panelEyebrowSx}>
              Conversation metadata
            </Typography>
            <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>
              Durable chat trace read from saved records; message text is redacted on this audit surface.
            </Typography>
          </Stack>
          <Chip label={detailLevel === "message" ? "message detail" : "conversation detail"} size="small" sx={neutralChipSx} />
        </Box>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label={`${data.messages.length} messages`} size="small" sx={infoChipSx} />
          <Chip label={`${data.toolCalls.length} tool calls`} size="small" sx={infoChipSx} />
          <Chip label={`${data.traces.length} traces`} size="small" sx={infoChipSx} />
          <Chip label={`${fallbackRate} fallback rate`} size="small" sx={fallbackTraceCount === 0 ? successChipSx : warningChipSx} />
          <Chip label={data.session.status} size="small" sx={successChipSx} />
        </Box>
        <Stack spacing={0.75}>
          <Typography sx={{ fontWeight: 900 }}>Conversation identifiers</Typography>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip label={`conversation ${shortId(data.session.id)}`} size="small" sx={neutralChipSx} />
            <Chip label={`target ${shortId(data.session.targetRoleId)}`} size="small" sx={neutralChipSx} />
            {data.session.defaultCommitId === undefined ? null : <Chip label={`commit ${shortId(data.session.defaultCommitId)}`} size="small" sx={neutralChipSx} />}
          </Box>
        </Stack>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip label="read-only" size="small" sx={infoChipSx} />
          <Chip label="conversation text redacted" size="small" sx={warningChipSx} />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders the reply-status order and equality proof.
function renderProofPanel(proof: StatusProof, audit: TraceConsoleChatDetailResponse["replyStatusAudit"]): ReactNode {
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
          Reply-status proof
        </Typography>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
          <Chip
            icon={proof.statusBeforeFinal ? <CheckCircleIcon /> : <WarningAmberIcon />}
            label={proof.statusBeforeFinal ? "Status before final response" : "Status order incomplete"}
            size="small"
            sx={proof.statusBeforeFinal ? successChipSx : errorChipSx}
          />
          <Chip
            icon={statusesMatch ? <CheckCircleIcon /> : <WarningAmberIcon />}
            label={statusesMatch ? "Saved replyStatus matches tool output" : "Saved replyStatus needs review"}
            size="small"
            sx={statusesMatch ? successChipSx : warningChipSx}
          />
          <Chip label={`${audit.statusToolCallCount} status tool calls`} size="small" sx={neutralChipSx} />
          <Chip label={`${audit.personaMessageCount} persona replies`} size="small" sx={neutralChipSx} />
        </Box>
        <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
          <TraceFact label="status tool output" value={proof.statusToolOutput ?? "not recorded"} />
          <TraceFact label="trace replyStatus" value={proof.traceReplyStatus ?? "not recorded"} />
          <TraceFact label="saved persona message replyStatus" value={proof.savedReplyStatus ?? "not recorded"} />
          <TraceFact
            label="ordered tool calls"
            value={`assess_persona_reply_status index ${formatIndex(proof.statusToolIndex)} / ${proof.finalToolCallName ?? "final response"} index ${formatIndex(proof.finalToolIndex)}`}
          />
        </Box>
      </Stack>
    </Box>
  );
}

// Renders one chat message card.
function renderMessagePanel(title: string, message: PersonaChatMessage | undefined): ReactNode {
  return (
    <Box sx={{ ...glassPanelSx, height: "100%" }}>
      <Stack spacing={1}>
        <Typography component="h2" sx={panelEyebrowSx}>
          {title}
        </Typography>
        {message === undefined ? (
          <Box sx={emptyPanelSx}>No message row recorded.</Box>
        ) : (
          <>
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
              <Chip label={shortId(message.id)} size="small" sx={neutralChipSx} />
              <Chip label={message.sender} size="small" sx={infoChipSx} />
              {message.replyStatus === undefined ? null : <Chip label={message.replyStatus} size="small" sx={successChipSx} />}
            </Box>
            <Typography sx={{ color: "text.secondary" }}>{formatDate(message.createdAt)}</Typography>
            <Box sx={emptyPanelSx}>{title} row recorded; raw conversation text is redacted in Trace Console.</Box>
          </>
        )}
      </Stack>
    </Box>
  );
}

// Renders trace ids and persisted evidence refs for the selected message/session.
function renderTraceFacts(trace: PersonaChatTrace | undefined): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.3}>
        <Typography component="h2" sx={panelEyebrowSx}>
          ProfileBlocks and trace facts
        </Typography>
        {trace === undefined ? (
          <Box sx={emptyPanelSx}>No chat trace row recorded.</Box>
        ) : (
          <Grid container spacing={1.5}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Target roles" value={`${trace.targetRoleIds.length} resolved`} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Persona commits" value={`${trace.usedPersonaCommitIds.length} used`} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="ProfileBlocks" value={`${trace.usedProfileBlockIds.length} block${trace.usedProfileBlockIds.length === 1 ? "" : "s"} retrieved`} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Tool order" value={`${trace.toolCallTraceIds.length} ordered tool traces`} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Agent strategy" value={trace.strategy ?? "not recorded"} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Agent rounds" value={trace.rounds === undefined ? "not recorded" : String(trace.rounds)} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Stop reason" value={trace.stopReason ?? "not recorded"} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <TraceFact label="Fallback reason" value={trace.fallbackReason ?? "none"} />
            </Grid>
          </Grid>
        )}
      </Stack>
    </Box>
  );
}

// Renders ordered tool call rows with bounded summaries.
function renderToolCalls(toolCalls: PersonaChatToolCall[]): ReactNode {
  return (
    <Box sx={glassPanelSx}>
      <Stack spacing={1.5}>
        <Typography component="h2" sx={panelEyebrowSx}>
          Tool calls in order
        </Typography>
        {toolCalls.length === 0 ? (
          <Box sx={emptyPanelSx}>No tool calls recorded.</Box>
        ) : (
          <Box data-testid="trace-chat-tool-call-list" sx={{ maxHeight: 480, overflowY: "auto", pr: 0.5 }}>
            <Stack spacing={1.25}>{toolCalls.map((toolCall, index) => renderToolCall(toolCall, index))}</Stack>
          </Box>
        )}
      </Stack>
    </Box>
  );
}

// Renders one ordered tool call row.
function renderToolCall(toolCall: PersonaChatToolCall, index: number): ReactNode {
  return (
    <Stack key={toolCall.id} spacing={0.8} sx={{ borderTop: index === 0 ? 0 : "1px solid rgba(255, 255, 255, 0.08)", pt: index === 0 ? 0 : 1.25 }}>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip label={`#${index + 1}`} size="small" sx={neutralChipSx} />
        <Typography sx={{ fontWeight: 800 }}>{toolCall.toolName}</Typography>
        <Chip label={toolCall.toolKind} size="small" sx={infoChipSx} />
        <Chip label={toolCall.status} size="small" sx={toolCall.status === "succeeded" ? successChipSx : warningChipSx} />
      </Box>
      <Typography sx={{ color: "text.secondary" }}>{formatDate(toolCall.createdAt)}</Typography>
      <Grid container spacing={1.2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <SummaryBox label="input summary" value={toolCall.inputSummary} />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <SummaryBox label="output summary" value={toolCall.outputSummary} />
        </Grid>
      </Grid>
    </Stack>
  );
}

// Renders trace issues for the current chat scope.
function renderIssues(issues: TraceConsoleChatDetailResponse["issues"]): ReactNode {
  if (issues.length === 0) {
    return null;
  }

  return (
    <Alert severity="warning" sx={{ bgcolor: "transparent", border: "1px solid rgba(245, 158, 11, 0.30)", borderRadius: 2 }}>
      <Stack spacing={0.8}>
        <Typography sx={{ fontWeight: 800 }}>Issues</Typography>
        {issues.map((issue) => (
          <Typography key={issue.id}>
            {issue.issueCode}: {issue.message}
          </Typography>
        ))}
      </Stack>
    </Alert>
  );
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

// Selects the persona-agent reply from a detail response.
function selectPersonaMessage(messages: PersonaChatMessage[]): PersonaChatMessage | undefined {
  return messages.find((message) => message.sender === "persona_agent");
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
function formatIndex(index: number): string {
  return index === -1 ? "missing" : String(index + 1);
}

// Formats an ISO timestamp for dense trace detail rows.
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
