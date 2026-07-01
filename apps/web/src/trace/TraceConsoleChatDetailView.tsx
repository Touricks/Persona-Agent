// Client-rendered read-only Persona Chat Trace Console detail view.

"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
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
      <Stack spacing={3}>
        <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Stack spacing={0.75}>
            <Typography component="h2" variant="h1">
              {detailLevel === "message" ? "Persona Chat Message Trace" : "Persona Chat Session Trace"}
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 820 }}>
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

        {state.status === "ready"
          ? renderReadyDetail(state.data, {
              detailLevel,
              sessionId,
              workspaceId,
              ...(userMessageId === undefined ? {} : { userMessageId })
            })
          : renderUnavailableDetail(state)}
      </Stack>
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
    <Stack spacing={2}>
      {renderSessionSummary(data, context.detailLevel)}
      {renderProofPanel(proof, data.replyStatusAudit)}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderMessageCard("User message", userMessage)}
        </Grid>
        <Grid size={{ xs: 12, lg: 6 }}>
          {renderMessageCard("Persona Agent reply", personaMessage)}
        </Grid>
      </Grid>

      {renderTraceFacts(selectedTrace)}
      {renderToolCalls(data.toolCalls)}
      {renderIssues(data.issues)}
    </Stack>
  );
}

// Renders a typed unavailable state.
function renderUnavailableDetail(state: TraceConsoleUnavailableState): ReactNode {
  return (
    <Alert severity="warning">
      <Stack spacing={0.5}>
        <Typography sx={{ fontWeight: 800 }}>Trace detail unavailable</Typography>
        <Typography>{state.message}</Typography>
        {state.statusCode === undefined ? null : <Typography>Status {state.statusCode}</Typography>}
      </Stack>
    </Alert>
  );
}

// Renders high-level session metadata and counts.
function renderSessionSummary(data: TraceConsoleChatDetailResponse, detailLevel: "message" | "session"): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.4}>
          <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
            <Stack spacing={0.5}>
              <Typography component="h3" variant="h3">
                Session metadata
              </Typography>
              <Typography sx={{ color: "text.secondary" }}>
                Durable chat trace read from Product API rows; message text is redacted on this audit surface.
              </Typography>
            </Stack>
            <Chip label={detailLevel === "message" ? "message detail" : "session detail"} size="small" />
          </Box>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip label={`${data.messages.length} messages`} size="small" />
            <Chip label={`${data.toolCalls.length} tool calls`} size="small" />
            <Chip label={`${data.traces.length} traces`} size="small" />
            <Chip label={data.session.status} size="small" />
          </Box>
          <Stack spacing={0.75}>
            <Typography sx={{ fontWeight: 900 }}>Session identifiers</Typography>
            <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
              <Chip label={`session ${shortId(data.session.id)}`} size="small" />
              <Chip label={`target ${shortId(data.session.targetRoleId)}`} size="small" />
              {data.session.defaultCommitId === undefined ? null : <Chip label={`commit ${shortId(data.session.defaultCommitId)}`} size="small" />}
            </Box>
          </Stack>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip color="info" label="read-only" size="small" />
            <Chip color="warning" label="conversation text redacted" size="small" />
          </Box>
        </Stack>
      </CardContent>
    </Card>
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
    <Card>
      <CardContent>
        <Stack spacing={1.4}>
          <Typography component="h3" variant="h3">
            Reply-status proof
          </Typography>
          <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
            <Chip
              color={proof.statusBeforeFinal ? "success" : "error"}
              icon={proof.statusBeforeFinal ? <CheckCircleIcon /> : <WarningAmberIcon />}
              label={proof.statusBeforeFinal ? "Status before final response" : "Status order incomplete"}
              size="small"
            />
            <Chip
              color={statusesMatch ? "success" : "warning"}
              icon={statusesMatch ? <CheckCircleIcon /> : <WarningAmberIcon />}
              label={statusesMatch ? "Saved replyStatus matches tool output" : "Saved replyStatus needs review"}
              size="small"
            />
            <Chip label={`${audit.statusToolCallCount} status tool calls`} size="small" />
            <Chip label={`${audit.personaMessageCount} persona replies`} size="small" />
          </Box>
          <List dense disablePadding>
            <ListItem disableGutters>
              <ListItemText primary="status tool output" secondary={proof.statusToolOutput ?? "not recorded"} />
            </ListItem>
            <ListItem disableGutters>
              <ListItemText primary="trace replyStatus" secondary={proof.traceReplyStatus ?? "not recorded"} />
            </ListItem>
            <ListItem disableGutters>
              <ListItemText primary="saved persona message replyStatus" secondary={proof.savedReplyStatus ?? "not recorded"} />
            </ListItem>
            <ListItem disableGutters>
              <ListItemText
                primary="ordered tool calls"
                secondary={`assess_persona_reply_status index ${formatIndex(proof.statusToolIndex)} / ${proof.finalToolCallName ?? "final response"} index ${formatIndex(proof.finalToolIndex)}`}
              />
            </ListItem>
          </List>
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders one chat message card.
function renderMessageCard(title: string, message: PersonaChatMessage | undefined): ReactNode {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent>
        <Stack spacing={1}>
          <Typography component="h3" variant="h3">
            {title}
          </Typography>
          {message === undefined ? (
            <Alert severity="info">No message row recorded.</Alert>
          ) : (
            <>
              <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
                <Chip label={shortId(message.id)} size="small" />
                <Chip label={message.sender} size="small" />
                {message.replyStatus === undefined ? null : <Chip color="success" label={message.replyStatus} size="small" />}
              </Box>
              <Typography sx={{ color: "text.secondary" }}>{formatDate(message.createdAt)}</Typography>
              <Alert severity="info">{title} row recorded; raw conversation text is redacted in Trace Console.</Alert>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders trace ids and persisted evidence refs for the selected message/session.
function renderTraceFacts(trace: PersonaChatTrace | undefined): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.3}>
          <Typography component="h3" variant="h3">
            ProfileBlocks and trace facts
          </Typography>
          {trace === undefined ? (
            <Alert severity="info">No chat trace row recorded.</Alert>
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
            </Grid>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders ordered tool call rows with bounded summaries.
function renderToolCalls(toolCalls: PersonaChatToolCall[]): ReactNode {
  return (
    <Card>
      <CardContent>
        <Stack spacing={1.5}>
          <Typography component="h3" variant="h3">
            Tool calls in order
          </Typography>
          {toolCalls.length === 0 ? (
            <Alert severity="info">No tool calls recorded.</Alert>
          ) : (
            <Stack divider={<Divider flexItem />} spacing={1.25}>
              {toolCalls.map((toolCall, index) => renderToolCall(toolCall, index))}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

// Renders one ordered tool call row.
function renderToolCall(toolCall: PersonaChatToolCall, index: number): ReactNode {
  return (
    <Stack key={toolCall.id} spacing={0.8}>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip label={`#${index + 1}`} size="small" />
        <Typography sx={{ fontWeight: 800 }}>{toolCall.toolName}</Typography>
        <Chip label={toolCall.toolKind} size="small" />
        <Chip color={toolCall.status === "succeeded" ? "success" : "warning"} label={toolCall.status} size="small" />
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
    <Alert severity="warning">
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
    <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1, p: 1 }}>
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
    <Stack spacing={0.6}>
      <Typography sx={{ color: "text.secondary", fontWeight: 800 }}>{label}</Typography>
      <Chip label={value} size="small" sx={{ width: "fit-content" }} />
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
