// Client-interactive "Provider 调用" section for the Persona Chat message trace detail (087-A W4).
//
// This is a debug surface: it renders the raw provider request/response bodies (instructions, input
// messages, tools, output text, usage, meta) so an operator can inspect exactly what every model call
// sent and received. By design this section does NOT run the redactTraceSummary pass the rest of the
// Trace Console uses — the whole point is to show the persona/prompt body verbatim. It carries a visible
// "debug view · includes persona and prompt body" badge so the exposure is never implicit.
//
// The reference list loads once when the message detail mounts; each row's full payload blob is fetched
// lazily only when the operator expands that row. payload === null with reason "payload_missing" means
// the reference row is dangling (meta_only gate or a missing object) and is shown as a graceful notice.

"use client";

import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import type { TFunction } from "i18next";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { PersonaChatModelCallRef } from "@persona-memory/contracts";

import { useTranslation } from "../i18n/config";
import { formatLocalDateTime } from "../i18n/datetime";
import { BoundedScrollPane } from "../shell/BoundedScrollPane";
import { formatModelCallTokenUsage } from "./model-call-format";
import {
  getTraceConsoleChatModelCallPayload,
  getTraceConsoleChatModelCalls,
  type TraceConsoleChatModelCallPayloadState,
  type TraceConsoleChatModelCallsState
} from "./trace-console-client";

interface ProviderModelCallsSectionProps {
  sessionId: string;
  userMessageId: string;
  workspaceId: string;
}

type ListState = { status: "loading" } | TraceConsoleChatModelCallsState;

type PayloadEntry = { status: "loading" } | TraceConsoleChatModelCallPayloadState;

// Renders the provider model-call reference list plus lazily-loaded per-call payload panels.
export function ProviderModelCallsSection({ sessionId, userMessageId, workspaceId }: ProviderModelCallsSectionProps): ReactNode {
  const { t } = useTranslation("trace");
  const [listState, setListState] = useState<ListState>({ status: "loading" });
  const [expandedId, setExpandedId] = useState<string | undefined>(undefined);
  const [payloads, setPayloads] = useState<Record<string, PayloadEntry>>({});

  useEffect(() => {
    let active = true;
    setListState({ status: "loading" });
    void getTraceConsoleChatModelCalls(workspaceId, sessionId, userMessageId).then((next) => {
      if (active) {
        setListState(next);
      }
    });

    return () => {
      active = false;
    };
  }, [sessionId, userMessageId, workspaceId]);

  // Toggles a row and lazily fetches its payload blob on first expand.
  function toggleRow(modelCall: PersonaChatModelCallRef): void {
    if (expandedId === modelCall.id) {
      setExpandedId(undefined);

      return;
    }

    setExpandedId(modelCall.id);
    // Reuse a cached payload only when it is still loading or already resolved. A prior "unavailable"
    // result (transient fetch/parse failure) must not be sticky: re-expanding refetches so the operator
    // isn't stuck on a stale error, and a success overwrites the cache.
    const cached = payloads[modelCall.id];
    if (cached !== undefined && cached.status !== "unavailable") {
      return;
    }

    setPayloads((current) => ({ ...current, [modelCall.id]: { status: "loading" } }));
    void getTraceConsoleChatModelCallPayload(workspaceId, sessionId, userMessageId, modelCall.id).then((next) => {
      setPayloads((current) => ({ ...current, [modelCall.id]: next }));
    });
  }

  return (
    <Box sx={glassPanelSx} data-testid="trace-chat-model-calls">
      <Stack spacing={1.5}>
        <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1, justifyContent: "space-between" }}>
          <Typography component="h2" sx={panelEyebrowSx}>
            {t("chatDetail.modelCalls.heading")}
          </Typography>
          <Chip label={t("chatDetail.modelCalls.debugBadge")} size="small" sx={warningChipSx} />
        </Box>
        <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>{t("chatDetail.modelCalls.description")}</Typography>
        {renderListBody(t, listState, { expandedId, payloads, toggleRow })}
      </Stack>
    </Box>
  );
}

// Renders the loading / unavailable / empty / populated list body.
function renderListBody(
  t: TFunction<"trace">,
  listState: ListState,
  interaction: { expandedId: string | undefined; payloads: Record<string, PayloadEntry>; toggleRow: (modelCall: PersonaChatModelCallRef) => void }
): ReactNode {
  if (listState.status === "loading") {
    return <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.loading")}</Box>;
  }
  if (listState.status === "unavailable") {
    return <Box sx={emptyPanelSx}>{listState.message}</Box>;
  }
  if (listState.data.modelCalls.length === 0) {
    return <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.empty")}</Box>;
  }

  return (
    <BoundedScrollPane dataTestId="trace-chat-model-call-list" maxHeight={560}>
      <Stack spacing={1.25}>
        {listState.data.modelCalls.map((modelCall, index) => (
          <ModelCallRow
            key={modelCall.id}
            expanded={interaction.expandedId === modelCall.id}
            index={index}
            modelCall={modelCall}
            payload={interaction.payloads[modelCall.id]}
            t={t}
            toggleRow={interaction.toggleRow}
          />
        ))}
      </Stack>
    </BoundedScrollPane>
  );
}

// Renders one model-call reference row with its metadata chips and expandable payload panel.
function ModelCallRow({
  expanded,
  index,
  modelCall,
  payload,
  t,
  toggleRow
}: {
  expanded: boolean;
  index: number;
  modelCall: PersonaChatModelCallRef;
  payload: PayloadEntry | undefined;
  t: TFunction<"trace">;
  toggleRow: (modelCall: PersonaChatModelCallRef) => void;
}): ReactNode {
  const tokens = extractTokenCounts(modelCall.tokenUsage);
  const regionId = `trace-model-call-${modelCall.id}`;

  return (
    <Stack spacing={0.8} sx={{ borderTop: index === 0 ? 0 : "1px solid rgba(255, 255, 255, 0.08)", pt: index === 0 ? 0 : 1.25 }}>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        <Chip label={t("chatDetail.modelCalls.seq", { seq: modelCall.callSeq })} size="small" sx={neutralChipSx} />
        <Chip
          label={modelCall.callKind === "final_reply" ? t("chatDetail.modelCalls.kindFinalReply") : t("chatDetail.modelCalls.kindRetrievalLoop")}
          size="small"
          sx={modelCall.callKind === "final_reply" ? infoChipSx : neutralChipSx}
        />
        <Typography sx={{ fontWeight: 800, overflowWrap: "anywhere" }}>{modelCall.modelRef}</Typography>
        <Chip
          label={modelCall.status === "succeeded" ? t("chatDetail.modelCalls.statusSucceeded") : t("chatDetail.modelCalls.statusFailed")}
          size="small"
          sx={modelCall.status === "succeeded" ? successChipSx : errorChipSx}
        />
        <Chip label={t("chatDetail.modelCalls.latency", { ms: modelCall.latencyMs })} size="small" sx={neutralChipSx} />
        {modelCall.httpStatus === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.httpStatus", { code: modelCall.httpStatus })} size="small" sx={neutralChipSx} />
        )}
        <Chip
          label={t("chatDetail.modelCalls.createdAt", { value: formatLocalDateTime(modelCall.createdAt, undefined, "short") })}
          size="small"
          sx={neutralChipSx}
        />
      </Box>
      <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 1 }}>
        {tokens.map((token) => (
          <Chip key={token.label} label={t(token.i18nKey, { count: token.value })} size="small" sx={neutralChipSx} />
        ))}
        {modelCall.reasoningEffort === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.reasoningEffort", { value: modelCall.reasoningEffort })} size="small" sx={neutralChipSx} />
        )}
        {modelCall.thinkingType === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.thinkingType", { value: modelCall.thinkingType })} size="small" sx={neutralChipSx} />
        )}
        {modelCall.payloadBytes === undefined ? null : (
          <Chip label={t("chatDetail.modelCalls.payloadBytes", { bytes: modelCall.payloadBytes })} size="small" sx={neutralChipSx} />
        )}
        {modelCall.truncated ? <Chip label={t("chatDetail.modelCalls.truncated")} size="small" sx={warningChipSx} /> : null}
      </Box>
      {modelCall.tokenUsage === undefined || tokens.length > 0 ? null : (
        <RawJsonPane label={t("chatDetail.modelCalls.rawTokenUsage")} value={modelCall.tokenUsage} />
      )}
      {modelCall.errorMessage === undefined ? null : (
        <Box sx={errorPanelSx}>{t("chatDetail.modelCalls.errorMessage", { message: modelCall.errorMessage })}</Box>
      )}
      <Box>
        <Button
          aria-controls={regionId}
          aria-expanded={expanded}
          onClick={() => toggleRow(modelCall)}
          size="small"
          startIcon={expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          sx={{ color: "#fbbf24", px: 0.5, textTransform: "none" }}
          variant="text"
        >
          {expanded ? t("chatDetail.modelCalls.collapsePayload") : t("chatDetail.modelCalls.expandPayload")}
        </Button>
      </Box>
      {expanded ? (
        <Box id={regionId} role="region">
          {renderPayload(t, payload)}
        </Box>
      ) : null}
    </Stack>
  );
}

// Renders the lazily-loaded payload blob (request/response/meta) for an expanded row.
function renderPayload(t: TFunction<"trace">, payload: PayloadEntry | undefined): ReactNode {
  if (payload === undefined || payload.status === "loading") {
    return <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.payloadLoading")}</Box>;
  }
  if (payload.status === "unavailable") {
    return <Box sx={emptyPanelSx}>{payload.message}</Box>;
  }
  if (payload.data.payload === null) {
    return <Box sx={emptyPanelSx}>{t("chatDetail.modelCalls.payloadMissing")}</Box>;
  }

  const blob = payload.data.payload;
  const request = asRecord(blob.request);
  const response = asRecord(blob.response);
  const meta = asRecord(blob.meta);
  const error = asRecord(blob.error);
  const instructions = typeof request?.instructions === "string" ? request.instructions : undefined;
  const input = request?.input;
  const tools = Array.isArray(request?.tools) ? request?.tools : undefined;
  const outputText = extractResponseOutputText(response);
  const usage = asRecord(response?.usage);

  return (
    <Stack spacing={1.25} sx={{ mt: 0.5 }}>
      {instructions === undefined ? null : <CollapsibleText label={t("chatDetail.modelCalls.requestInstructions")} value={instructions} t={t} />}
      {input === undefined ? null : <RawJsonPane label={t("chatDetail.modelCalls.requestInput")} value={input} />}
      {tools === undefined ? null : <ToolsPane t={t} tools={tools} />}
      {outputText === undefined ? null : <PreTextPane label={t("chatDetail.modelCalls.responseOutput")} value={outputText} />}
      {usage === undefined ? null : <RawJsonPane label={t("chatDetail.modelCalls.responseUsage")} value={usage} />}
      {meta === undefined ? null : <MetaPane meta={meta} t={t} />}
      {error === undefined ? null : <RawJsonPane label={t("chatDetail.modelCalls.payloadError")} value={error} />}
    </Stack>
  );
}

// Renders the request instructions as collapsible verbatim monospace text.
function CollapsibleText({ label, value, t }: { label: string; value: string; t: TFunction<"trace"> }): ReactNode {
  const [open, setOpen] = useState(false);

  return (
    <Box>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
        <Typography sx={fieldLabelSx}>{label}</Typography>
        <Button onClick={() => setOpen((current) => !current)} size="small" sx={{ color: "#fbbf24", textTransform: "none" }} variant="text">
          {open ? t("chatDetail.modelCalls.collapse") : t("chatDetail.modelCalls.expand")}
        </Button>
      </Box>
      {open ? (
        <BoundedScrollPane maxHeight={320}>
          <Typography component="pre" sx={monoTextSx}>
            {value}
          </Typography>
        </BoundedScrollPane>
      ) : null}
    </Box>
  );
}

// Renders arbitrary structured payload as pretty-printed JSON inside a bounded scroll pane.
function RawJsonPane({ label, value }: { label: string; value: unknown }): ReactNode {
  return (
    <Box>
      <Typography sx={fieldLabelSx}>{label}</Typography>
      <BoundedScrollPane maxHeight={320}>
        <Typography component="pre" sx={monoTextSx}>
          {stringifyJson(value)}
        </Typography>
      </BoundedScrollPane>
    </Box>
  );
}

// Renders verbatim text (e.g. response output) inside a bounded scroll pane.
function PreTextPane({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <Box>
      <Typography sx={fieldLabelSx}>{label}</Typography>
      <BoundedScrollPane maxHeight={320}>
        <Typography component="pre" sx={monoTextSx}>
          {value}
        </Typography>
      </BoundedScrollPane>
    </Box>
  );
}

// Renders the request tools as a name list with a collapsible raw schema pane.
function ToolsPane({ t, tools }: { t: TFunction<"trace">; tools: unknown[] }): ReactNode {
  const [open, setOpen] = useState(false);
  const names = tools.map((tool) => extractToolName(tool)).filter((name): name is string => name !== undefined);

  return (
    <Box>
      <Box sx={{ alignItems: "center", display: "flex", flexDirection: "row", gap: 1, justifyContent: "space-between" }}>
        <Typography sx={fieldLabelSx}>{t("chatDetail.modelCalls.requestTools", { count: tools.length })}</Typography>
        <Button onClick={() => setOpen((current) => !current)} size="small" sx={{ color: "#fbbf24", textTransform: "none" }} variant="text">
          {open ? t("chatDetail.modelCalls.hideSchema") : t("chatDetail.modelCalls.showSchema")}
        </Button>
      </Box>
      <Box sx={{ display: "flex", flexDirection: "row", flexWrap: "wrap", gap: 0.75, mt: 0.5 }}>
        {names.length === 0 ? (
          <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>{t("chatDetail.modelCalls.toolsUnnamed")}</Typography>
        ) : (
          names.map((name, nameIndex) => <Chip key={`${name}-${nameIndex}`} label={name} size="small" sx={infoChipSx} />)
        )}
      </Box>
      {open ? (
        <BoundedScrollPane maxHeight={320} sx={{ mt: 0.5 }}>
          <Typography component="pre" sx={monoTextSx}>
            {stringifyJson(tools)}
          </Typography>
        </BoundedScrollPane>
      ) : null}
    </Box>
  );
}

// Renders the payload meta facts (duration, provider status, ids, timestamps).
function MetaPane({ meta, t }: { meta: Record<string, unknown>; t: TFunction<"trace"> }): ReactNode {
  const facts: { label: string; value: string }[] = [];
  if (typeof meta.durationMs === "number") {
    facts.push({ label: t("chatDetail.modelCalls.metaDuration"), value: t("chatDetail.modelCalls.latency", { ms: meta.durationMs }) });
  }
  if (typeof meta.providerStatus === "string") {
    facts.push({ label: t("chatDetail.modelCalls.metaProviderStatus"), value: meta.providerStatus });
  }
  if (typeof meta.providerResponseId === "string") {
    facts.push({ label: t("chatDetail.modelCalls.metaProviderResponseId"), value: meta.providerResponseId });
  }
  if (typeof meta.httpStatus === "number") {
    facts.push({ label: t("chatDetail.modelCalls.metaHttpStatus"), value: String(meta.httpStatus) });
  }
  if (typeof meta.completedAt === "string") {
    facts.push({ label: t("chatDetail.modelCalls.metaCompletedAt"), value: formatLocalDateTime(meta.completedAt, undefined, "short") });
  }

  if (facts.length === 0) {
    return <RawJsonPane label={t("chatDetail.modelCalls.meta")} value={meta} />;
  }

  return (
    <Box>
      <Typography sx={fieldLabelSx}>{t("chatDetail.modelCalls.meta")}</Typography>
      <Box sx={{ display: "grid", gap: 0.75, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" }, mt: 0.5 }}>
        {facts.map((fact) => (
          <Stack key={fact.label} spacing={0.4} sx={metaFactSx}>
            <Typography sx={{ color: "#8a93a8", fontSize: "0.68rem", fontWeight: 900, letterSpacing: "0.04em", textTransform: "uppercase" }}>
              {fact.label}
            </Typography>
            <Typography sx={{ color: "#F5F7FB", fontWeight: 700, overflowWrap: "anywhere" }}>{fact.value}</Typography>
          </Stack>
        ))}
      </Box>
    </Box>
  );
}

// Extracts the four token tiers from a tokenUsage record via the shared `formatModelCallTokenUsage` helper
// (tolerant of the Responses `input_tokens`/`output_tokens` and Chat-Completions `prompt_tokens`/
// `completion_tokens` aliases, plus `output_tokens_details.reasoning_tokens` and `total_tokens`); returns
// [] when the record carries no recognized tier so the caller falls back to the raw-JSON pane.
function extractTokenCounts(tokenUsage: Record<string, unknown> | undefined): { label: string; i18nKey: string; value: number }[] {
  const usage = formatModelCallTokenUsage(tokenUsage);
  const counts: { label: string; i18nKey: string; value: number }[] = [];
  if (usage.promptTokens !== undefined) {
    counts.push({ label: "input", i18nKey: "chatDetail.modelCalls.inputTokens", value: usage.promptTokens });
  }
  if (usage.completionTokens !== undefined) {
    counts.push({ label: "output", i18nKey: "chatDetail.modelCalls.outputTokens", value: usage.completionTokens });
  }
  if (usage.reasoningTokens !== undefined) {
    counts.push({ label: "reasoning", i18nKey: "chatDetail.modelCalls.reasoningTokens", value: usage.reasoningTokens });
  }
  if (usage.totalTokens !== undefined) {
    counts.push({ label: "total", i18nKey: "chatDetail.modelCalls.totalTokens", value: usage.totalTokens });
  }

  return counts;
}

// Best-effort extraction of the assistant text from a Responses-API output array.
function extractResponseOutputText(response: Record<string, unknown> | undefined): string | undefined {
  const output = response?.output;
  if (!Array.isArray(output)) {
    return undefined;
  }

  const parts: string[] = [];
  for (const item of output) {
    const content = asRecord(item)?.content;
    if (!Array.isArray(content)) {
      continue;
    }
    for (const block of content) {
      const record = asRecord(block);
      if (record !== undefined && typeof record.text === "string" && typeof record.type === "string" && record.type.includes("text")) {
        parts.push(record.text);
      }
    }
  }

  return parts.length === 0 ? undefined : parts.join("\n");
}

// Best-effort extraction of a tool's display name across common Responses-API tool shapes.
function extractToolName(tool: unknown): string | undefined {
  const record = asRecord(tool);
  if (record === undefined) {
    return undefined;
  }
  if (typeof record.name === "string") {
    return record.name;
  }
  const functionName = asRecord(record.function)?.name;

  return typeof functionName === "string" ? functionName : undefined;
}

// Narrows an unknown value to a plain record.
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

// Pretty-prints any JSON-serializable value for the debug panes (no redaction — debug surface).
function stringifyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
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

const errorPanelSx = {
  background: "rgba(248, 113, 113, 0.08)",
  border: "1px solid rgba(248, 113, 113, 0.3)",
  borderRadius: "10px",
  color: "#fca5a5",
  fontSize: "0.84rem",
  p: 1.25
};

const fieldLabelSx = {
  color: "#8a93a8",
  fontSize: "0.7rem",
  fontWeight: 900,
  letterSpacing: "0.04em",
  textTransform: "uppercase"
};

const monoTextSx = {
  color: "#e6ebf5",
  fontFamily: "monospace",
  fontSize: "0.8rem",
  m: 0,
  overflowWrap: "anywhere",
  whiteSpace: "pre-wrap"
};

const metaFactSx = {
  background: "rgba(255, 255, 255, 0.025)",
  border: "1px solid rgba(255, 255, 255, 0.07)",
  borderRadius: 1.25,
  p: 1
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
