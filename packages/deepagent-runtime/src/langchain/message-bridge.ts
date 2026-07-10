// The ONE contract↔LangChain role mapping (problem-survey direction A) and the pure projection
// pair (D6): PersonaChatMessage rows ↔ LangChain BaseMessage[] and one loop AIMessage → a
// persistable trace-channel row input. No other file may branch on sender↔message-type
// correspondence. Pure functions, no IO — the whole module is a set of deterministic projections.
import { AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import type {
  PersonaChatChannel,
  PersonaChatMessage,
  PersonaChatMessageContent,
  PersonaChatSender,
  PersonaChatToolKind,
  PersonaChatToolResultSummary
} from "@persona-memory/contracts";

// D3: one retrieval-loop intermediate turn, ready for trace-channel persistence. Structurally
// mirrored by @persona-memory/db RecordPersonaChatReplyForUserMessageInput.loopMessages so
// deepagent-runtime stays db-free (same pattern as PersonaChatReplyPersistenceInput).
export interface PersonaChatLoopMessageInput {
  sender: "assistant" | "tool";
  content: PersonaChatMessageContent;
}

// The ONE contract↔LangChain role mapping (problem-survey direction A). Provider wire roles stay
// confined to the model.ts adapter; this table is the only sender↔message-type correspondence.
export const senderByMessageType = {
  human: "user",
  ai: "assistant",
  system: "system",
  tool: "tool"
} as const satisfies Record<string, PersonaChatSender>;

const DEFAULT_HISTORY_LIMIT = 20;
const DEFAULT_CHAR_BUDGET = 16_000;

// Projection 1: contract rows → LangChain messages (pure, lossless for user/assistant text and
// tool_call structure; tool_result content is the deterministic renderToolResultText projection).
// The orchestrator loop passes channel:"chat" so past trace-channel turns never re-enter the prompt
// (084 §4.2); limit + charBudget replicate the previous flattened-history truncation semantics with
// deterministic drop-oldest (whole turns, never half a message).
export function toBaseMessages(
  messages: readonly PersonaChatMessage[],
  options: {
    channel: PersonaChatChannel;
    excludeMessageId?: string;
    limit?: number;
    charBudget?: number;
  }
): BaseMessage[] {
  const limit = options.limit ?? DEFAULT_HISTORY_LIMIT;
  const charBudget = options.charBudget ?? DEFAULT_CHAR_BUDGET;
  const scoped = messages.filter(
    (message) => message.channel === options.channel && message.id !== options.excludeMessageId
  );
  const recent = scoped.slice(-limit);
  const budgeted = applyCharBudget(recent, charBudget);

  return budgeted.map(toBaseMessage);
}

// Projection 2 (inverse): one loop AIMessage → a persistable trace-channel row input. An AIMessage
// carrying tool_calls becomes a tool_use row; a plain AIMessage becomes an assistant text row.
// Callers must only pass messages with persistable content (see aiMessageHasPersistableContent).
export function fromAIMessage(message: AIMessage): PersonaChatLoopMessageInput {
  const text = normalizeWhitespace(messageContentToText(message.content));
  const toolCalls = (message.tool_calls ?? []).map((toolCall, index) => ({
    toolCallId: toolCall.id ?? `tool_call_${index}`,
    toolName: toolCall.name,
    args: isRecord(toolCall.args) ? toolCall.args : {}
  }));
  if (toolCalls.length > 0) {
    return {
      sender: "assistant",
      content: {
        kind: "tool_use",
        ...(text.length === 0 ? {} : { text }),
        toolCalls
      }
    };
  }

  return { sender: "assistant", content: { kind: "text", text } };
}

// Returns whether an AIMessage carries content worth persisting as a trace row (a tool_use round or
// a non-empty assistant thinking text). Degenerate empty-empty responses are skipped so the DB
// content-shape CHECK (text rows require non-empty text) is never violated.
export function aiMessageHasPersistableContent(message: AIMessage): boolean {
  if ((message.tool_calls ?? []).length > 0) {
    return true;
  }

  return normalizeWhitespace(messageContentToText(message.content)).length > 0;
}

// Builds the tool-result row input where the loop already holds typed metadata (toolCallId shared
// with the ToolMessage.tool_call_id, so trace-console alignment is exact).
export function buildToolResultMessage(input: {
  toolCallId: string;
  toolName: string;
  toolKind: PersonaChatToolKind;
  status: "succeeded" | "rejected" | "failed";
  summary: PersonaChatToolResultSummary;
}): PersonaChatLoopMessageInput {
  return {
    sender: "tool",
    content: {
      kind: "tool_result",
      toolCallId: input.toolCallId,
      toolName: input.toolName,
      toolKind: input.toolKind,
      status: input.status,
      summary: input.summary
    }
  };
}

// The single deterministic textual projection of a tool_result payload — used by toBaseMessages for
// ToolMessage.content and by any prompt-side rendering. Kills F7 duality: exactly one string
// formatter remains per position by design (composeRecentHistoryBlock for the final generate input,
// renderToolResultText for tool turns). Stable key order keeps the projection byte-deterministic.
export function renderToolResultText(content: Extract<PersonaChatMessageContent, { kind: "tool_result" }>): string {
  const summary = content.summary;
  const parts: string[] = [`tool_result: ${content.toolName}`, `status: ${content.status}`];
  if (summary.section !== undefined) {
    parts.push(`section: ${summary.section}`);
  }
  if (summary.query !== undefined) {
    parts.push(`query: ${summary.query}`);
  }
  if (summary.profileBlockIds.length > 0) {
    parts.push(`blocks: ${summary.profileBlockIds.join(",")}`);
  }
  if (summary.outputLength !== undefined) {
    parts.push(`outputLength: ${summary.outputLength}`);
  }
  if (summary.emptySection === true) {
    parts.push("emptySection: true");
  }
  if (summary.error !== undefined) {
    parts.push(`error: ${summary.error}`);
  }

  return parts.join("; ");
}

// Projects one contract message row into its LangChain BaseMessage.
function toBaseMessage(message: PersonaChatMessage): BaseMessage {
  const content = message.content;
  if (content.kind === "tool_result") {
    return new ToolMessage({
      content: renderToolResultText(content),
      tool_call_id: content.toolCallId,
      name: content.toolName
    });
  }
  if (content.kind === "tool_use") {
    return new AIMessage({
      content: normalizeWhitespace(content.text ?? ""),
      tool_calls: content.toolCalls.map((toolCall) => ({
        id: toolCall.toolCallId,
        name: toolCall.toolName,
        args: toolCall.args,
        type: "tool_call" as const
      }))
    });
  }

  const text = normalizeWhitespace(content.text);
  if (message.sender === "assistant") {
    return new AIMessage(text);
  }
  if (message.sender === "system") {
    return new SystemMessage(text);
  }

  return new HumanMessage(text);
}

// Drops whole oldest turns until the projected-text total fits the char budget (deterministic).
function applyCharBudget(messages: readonly PersonaChatMessage[], charBudget: number): PersonaChatMessage[] {
  const result = [...messages];
  let total = result.reduce((sum, message) => sum + messageCharLength(message), 0);
  while (result.length > 0 && total > charBudget) {
    const [removed] = result.splice(0, 1);
    if (removed !== undefined) {
      total -= messageCharLength(removed);
    }
  }

  return result;
}

// Measures the projected-text length of a row for the char budget accounting.
function messageCharLength(message: PersonaChatMessage): number {
  const content = message.content;
  if (content.kind === "tool_result") {
    return renderToolResultText(content).length;
  }
  if (content.kind === "tool_use") {
    return normalizeWhitespace(content.text ?? "").length;
  }

  return normalizeWhitespace(content.text).length;
}

// Collapses whitespace runs into single spaces (parity with the removed formatRecentMessages).
function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

// Flattens LangChain message content (string or content-part array) into plain text.
function messageContentToText(content: BaseMessage["content"]): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : JSON.stringify(part)))
    .join("\n");
}

// Narrows unknown values to records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
