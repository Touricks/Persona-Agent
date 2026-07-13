// Bounded Persona Chat LangChain retrieval loop.
import { AIMessage, BaseMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import type { PersonaChatMessage, PersonaChatToolResultSummary, PersonaReplySignals } from "@persona-memory/contracts";
import { resolveActivePrompt, type ProviderPromptTemplateEntry } from "@persona-memory/ai";
import type { PersonaChatProfileReadToolReader, PersonaChatReplyPersistenceToolCallInput } from "../orchestrator";
import {
  appendRejectedUnknownToolCall,
  createPersonaChatLangChainTools,
  createPersonaChatProviderToolSchemas,
  type PersonaChatLangChainTool,
  type PersonaChatProviderToolSchema
} from "./tools";
import { normalizeToolCalls, summarizeError, summarizeRejectedArgs } from "./shared";
import {
  aiMessageHasPersistableContent,
  buildToolResultMessage,
  fromAIMessage,
  toBaseMessages,
  type PersonaChatLoopMessageInput
} from "./message-bridge";
import { createAgentRunSummary, PersonaChatTraceBuffer, type PersonaChatAgentRunSummary } from "./trace-bridge";

export interface PersonaChatLangChainModel {
  ensureFunctionCallingAvailable?: () => Promise<void>;
  invoke(
    messages: BaseMessage[],
    options: {
      tools: readonly PersonaChatProviderToolSchema[];
      tool_choice: "auto" | "emit_persona_reply_signals";
      maxOutputTokens: number;
    }
  ): Promise<AIMessage>;
}

export interface RunLangChainRetrievalInput {
  model: PersonaChatLangChainModel;
  reader: PersonaChatProfileReadToolReader;
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  targetRoleId: string;
  personaCommitId?: string;
  userMessageText: string;
  recentMessages: readonly PersonaChatMessage[];
  maxToolRounds: number;
}

export interface PersonaChatLangChainRetrievalResult {
  profileBlocks: string[];
  historyBlocks: string[];
  profileBlockIds: string[];
  ambiguitySignals: string[];
  missingProfileSignals: string[];
  topicHint: string | null;
  toolCalls: PersonaChatReplyPersistenceToolCallInput[];
  // D3: the retrieval-loop intermediate turns (assistant tool_use rounds + tool_result rounds),
  // ready for trace-channel persistence alongside the final reply.
  loopMessages: PersonaChatLoopMessageInput[];
  run: PersonaChatAgentRunSummary;
}

// Creates the LangGraph ReactAgent harness object for compatibility probes and future streaming.
export function createPersonaChatReactAgentHarness(input: {
  model: PersonaChatLangChainModel;
  tools: readonly PersonaChatLangChainTool[];
  prompt: string;
}): unknown {
  return createReactAgent({
    llm: input.model as never,
    tools: input.tools as never,
    prompt: input.prompt,
    checkpointer: false,
    version: "v2"
  });
}

// Runs the bounded Persona Chat LangChain retrieval and signal loop.
export async function runLangChainRetrieval(input: RunLangChainRetrievalInput): Promise<PersonaChatLangChainRetrievalResult> {
  await input.model.ensureFunctionCallingAvailable?.();
  const traceBuffer = new PersonaChatTraceBuffer();
  const tools = createPersonaChatLangChainTools({
    reader: input.reader,
    traceBuffer,
    context: { sessionId: input.sessionId, targetRoleId: input.targetRoleId }
  });
  const providerTools = createPersonaChatProviderToolSchemas(tools);
  // D6: real multi-turn history — SystemMessage(loop prompt) + prior chat-channel turns projected
  // to BaseMessage[] (trace-channel loop turns are never re-injected, 084 §4.2) + the current user
  // message. Replaces the S1 flattened-string recentMessages line.
  const messages: BaseMessage[] = [
    new SystemMessage(buildLoopPrompt(input)),
    ...toBaseMessages(input.recentMessages, { channel: "chat", excludeMessageId: input.userMessageId }),
    new HumanMessage(input.userMessageText)
  ];
  // D3: the loop's own intermediate turns, buffered for trace-channel persistence.
  const loopMessages: PersonaChatLoopMessageInput[] = [];
  const profileBlocks: string[] = [];
  const historyBlocks: string[] = [];
  const profileBlockIds = new Set<string>();
  let signals: PersonaReplySignals | undefined;
  let toolInputFailureCount = 0;
  // 099: when a round returns plain assistant text (no tool call), the next round is escalated to force
  // signal emission instead of echoing that text back to the provider (see the toolCalls.length === 0
  // branch below).
  let forceEmitNext = false;

  for (let round = 1; round <= input.maxToolRounds; round += 1) {
    const forceEmit = forceEmitNext || round === input.maxToolRounds;
    const response = await input.model.invoke(messages, {
      tools: providerTools,
      tool_choice: forceEmit ? "emit_persona_reply_signals" : "auto",
      maxOutputTokens: 1024
    });
    // Trace-channel buffering is unconditional (trace truthfulness): every round's assistant content is
    // recorded even when the plain-text branch below declines to feed it back to the provider.
    if (aiMessageHasPersistableContent(response)) {
      loopMessages.push(fromAIMessage(response));
    }
    const toolCalls = normalizeToolCalls(response);
    if (toolCalls.length === 0) {
      // 099: a plain-text round (the model chit-chatted instead of calling a tool) must NOT be pushed
      // back into `messages`. A trailing assistant `message` item makes doubao-seed-2-1-pro read the
      // next request as assistant continuation/prefill (HTTP 400 without `partial`; wrong "continue
      // writing that reply" semantics with `partial: true`). Instead escalate: force the next round to
      // emit reply signals so the loop closes with signals and the request tail stays a user item. If
      // this round was ALREADY the forced-emit round and still produced no tool call, terminate via the
      // existing max_rounds fallback.
      if (forceEmit) {
        return finishLangChainRetrieval({
          profileBlocks,
          historyBlocks,
          profileBlockIds,
          loopMessages,
          signals,
          traceBuffer,
          rounds: round,
          stopReason: "max_rounds",
          fallbackReason: "max_rounds_without_signals"
        });
      }
      forceEmitNext = true;
      continue;
    }

    // 099: only rounds that actually produced tool calls are echoed back into the provider messages —
    // the ReAct continuation needs the assistant tool_use turn before its ToolMessage outputs. Any
    // pending plain-text escalation is consumed once a productive tool round lands.
    messages.push(response);
    forceEmitNext = false;

    for (const toolCall of toolCalls) {
      const tool = tools.find((entry) => entry.name === toolCall.name);
      if (tool === undefined) {
        appendRejectedUnknownToolCall(traceBuffer, toolCall.name, toolCall.args);
        return finishLangChainRetrieval({
          profileBlocks,
          historyBlocks,
          profileBlockIds,
          loopMessages,
          signals,
          traceBuffer,
          rounds: round,
          stopReason: "fallback",
          fallbackReason: `unknown_tool:${toolCall.name}`
        });
      }

      try {
        const output = await tool.call(toolCall.args);
        messages.push(new ToolMessage({ content: output.content, name: tool.name, tool_call_id: toolCall.id }));
        loopMessages.push(
          buildToolResultMessage({
            toolCallId: toolCall.id,
            toolName: tool.name,
            toolKind: toolKindForToolName(tool.name),
            status: "succeeded",
            summary: buildSucceededToolResultSummary(toolCall.args, output)
          })
        );
        if (output.profileBlock !== undefined && tool.name === "get_history_messages") {
          historyBlocks.push(output.profileBlock);
        } else if (output.profileBlock !== undefined && output.profileBlock.includes("[ProfileBlock]")) {
          profileBlocks.push(output.profileBlock);
          for (const blockId of extractProfileBlockIds(output.profileBlock)) {
            profileBlockIds.add(blockId);
          }
        }
        if (output.signals !== undefined) {
          signals = output.signals;
          return finishLangChainRetrieval({
            profileBlocks,
            historyBlocks,
            profileBlockIds,
            loopMessages,
            signals,
            traceBuffer,
            rounds: round,
            stopReason: "completed"
          });
        }
      } catch (error) {
        toolInputFailureCount += 1;
        traceBuffer.append({
          toolName: tool.name,
          toolKind: tool.name === "emit_persona_reply_signals" ? "reply_status" : "profile_read",
          inputSummary: summarizeRejectedArgs(toolCall.args),
          outputSummary: { error: summarizeError(error), attempt: toolInputFailureCount },
          status: "rejected"
        });
        messages.push(new ToolMessage({ content: `Tool input rejected: ${summarizeError(error)}`, name: tool.name, tool_call_id: toolCall.id }));
        loopMessages.push(
          buildToolResultMessage({
            toolCallId: toolCall.id,
            toolName: tool.name,
            toolKind: toolKindForToolName(tool.name),
            status: "rejected",
            summary: { profileBlockIds: [], error: summarizeError(error) }
          })
        );
        if (toolInputFailureCount > 1) {
          return finishLangChainRetrieval({
            profileBlocks,
            historyBlocks,
            profileBlockIds,
            loopMessages,
            signals,
            traceBuffer,
            rounds: round,
            stopReason: "fallback",
            fallbackReason: `tool_input_rejected:${tool.name}`
          });
        }
      }
    }
  }

  return finishLangChainRetrieval({
    profileBlocks,
    historyBlocks,
    profileBlockIds,
    loopMessages,
    signals,
    traceBuffer,
    rounds: input.maxToolRounds,
    stopReason: "max_rounds",
    fallbackReason: "max_rounds_without_signals"
  });
}

// Builds the compact system prompt for the retrieval loop. History is now injected as real
// BaseMessage turns (D6), so the prompt no longer carries a flattened recentMessages line.
function buildLoopPrompt(input: RunLangChainRetrievalInput): string {
  const prompt = requireChatAgentPromptTemplate();
  return [
    prompt.systemPrompt,
    prompt.taskPrompt,
    "Runtime context:",
    `workspaceId: ${input.workspaceId}`,
    `sessionId: ${input.sessionId}`,
    `userMessageId: ${input.userMessageId}`,
    `targetRoleId: ${input.targetRoleId}`,
    ...(input.personaCommitId === undefined ? [] : [`personaCommitId: ${input.personaCommitId}`]),
    `currentUserMessage: ${input.userMessageText}`
  ].join("\n");
}

// Resolves the active Persona Chat agent system prompt, honoring AI_PROMPT_OVERRIDES.
function requireChatAgentPromptTemplate(): ProviderPromptTemplateEntry {
  return resolveActivePrompt("persona.reply_signals.emit.v1");
}

// Maps a loop tool name to its structured tool kind for the tool_result row (mirrors the trace
// buffer's reply_status/profile_read split).
function toolKindForToolName(toolName: string): "profile_read" | "reply_status" {
  return toolName === "emit_persona_reply_signals" ? "reply_status" : "profile_read";
}

// Builds the structured tool_result summary for a succeeded loop tool call from the same fields the
// trace buffer summarizes (section/blockIds/outputLength) plus the query when the args carried one.
function buildSucceededToolResultSummary(
  args: Record<string, unknown>,
  output: { content: string; profileBlock?: string }
): PersonaChatToolResultSummary {
  const block = output.profileBlock;
  const section = block === undefined ? undefined : firstRegexCapture(block, /^section:\s*(.+)$/imu);
  const profileBlockIds = block === undefined ? [] : extractProfileBlockIds(block);
  const query = typeof args.query === "string" && args.query.length > 0 ? args.query : undefined;

  return {
    ...(section === undefined ? {} : { section }),
    ...(query === undefined ? {} : { query }),
    profileBlockIds,
    outputLength: output.content.length
  };
}

// Finishes a LangChain retrieval result with normalized trace metadata.
function finishLangChainRetrieval(input: {
  profileBlocks: string[];
  historyBlocks: string[];
  profileBlockIds: Set<string>;
  loopMessages: PersonaChatLoopMessageInput[];
  signals: PersonaReplySignals | undefined;
  traceBuffer: PersonaChatTraceBuffer;
  rounds: number;
  stopReason: PersonaChatAgentRunSummary["stopReason"];
  fallbackReason?: string;
}): PersonaChatLangChainRetrievalResult {
  return {
    profileBlocks: input.profileBlocks,
    historyBlocks: input.historyBlocks,
    profileBlockIds: [...input.profileBlockIds],
    ambiguitySignals: input.signals?.ambiguitySignals ?? [],
    missingProfileSignals: input.signals?.missingProfileSignals ?? [],
    topicHint: input.signals?.topicHint ?? null,
    toolCalls: input.traceBuffer.drain(),
    loopMessages: input.loopMessages,
    run: createAgentRunSummary({
      strategy: "langchain",
      rounds: input.rounds,
      stopReason: input.stopReason,
      ...(input.fallbackReason === undefined ? {} : { fallbackReason: input.fallbackReason })
    })
  };
}

// Extracts profile block ids from string block wrappers.
function extractProfileBlockIds(profileBlock: string): string[] {
  return [...profileBlock.matchAll(/^blockId:\s*(\S+)$/gimu)].map((match) => match[1]).filter((value): value is string => value !== undefined);
}

// Returns the first regex capture from a string block, or undefined when absent/empty.
function firstRegexCapture(value: string, pattern: RegExp): string | undefined {
  const capture = pattern.exec(value)?.[1]?.trim();
  return capture === undefined || capture.length === 0 ? undefined : capture;
}

// normalizeToolCalls/summarize helpers moved to ./shared (B5: shared with the ProfileBuild loop).
