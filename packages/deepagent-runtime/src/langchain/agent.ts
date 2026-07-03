// Bounded Persona Chat LangChain retrieval loop.
import { AIMessage, BaseMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import type { PersonaReplySignals } from "@persona-memory/contracts";
import type { PersonaChatMessage } from "@persona-memory/contracts";
import { getProviderPromptTemplate } from "@persona-memory/provider-surface";
import type { PersonaChatProfileReadToolReader, PersonaChatReplyPersistenceToolCallInput } from "../orchestrator";
import {
  appendRejectedUnknownToolCall,
  createPersonaChatLangChainTools,
  createPersonaChatProviderToolSchemas,
  type PersonaChatLangChainTool,
  type PersonaChatProviderToolSchema
} from "./tools";
import { createAgentRunSummary, PersonaChatTraceBuffer, type PersonaChatAgentRunSummary } from "./trace-bridge";

const chatAgentPromptTemplateId = "prompt.persona.chat_agent.system.v1";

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
  const tools = createPersonaChatLangChainTools({ reader: input.reader, traceBuffer });
  const providerTools = createPersonaChatProviderToolSchemas(tools);
  const messages: BaseMessage[] = [new HumanMessage(buildLoopPrompt(input))];
  const profileBlocks: string[] = [];
  const historyBlocks: string[] = [];
  const profileBlockIds = new Set<string>();
  let signals: PersonaReplySignals | undefined;
  let toolInputFailureCount = 0;

  for (let round = 1; round <= input.maxToolRounds; round += 1) {
    const response = await input.model.invoke(messages, {
      tools: providerTools,
      tool_choice: round === input.maxToolRounds ? "emit_persona_reply_signals" : "auto",
      maxOutputTokens: 1024
    });
    messages.push(response);
    const toolCalls = normalizeToolCalls(response);
    if (toolCalls.length === 0) {
      continue;
    }

    for (const toolCall of toolCalls) {
      const tool = tools.find((entry) => entry.name === toolCall.name);
      if (tool === undefined) {
        appendRejectedUnknownToolCall(traceBuffer, toolCall.name, toolCall.args);
        return finishLangChainRetrieval({
          profileBlocks,
          historyBlocks,
          profileBlockIds,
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
        if (output.profileBlock !== undefined && tool.name === "get_chat_history_block") {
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
        if (toolInputFailureCount > 1) {
          return finishLangChainRetrieval({
            profileBlocks,
            historyBlocks,
            profileBlockIds,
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
    signals,
    traceBuffer,
    rounds: input.maxToolRounds,
    stopReason: "max_rounds",
    fallbackReason: "max_rounds_without_signals"
  });
}

// Builds the compact system/user prompt for the retrieval loop.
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
    `recentMessages: ${formatRecentMessages(input.recentMessages, input.userMessageId)}`,
    `currentUserMessage: ${input.userMessageText}`
  ].join("\n");
}

// Loads the repository-owned Persona Chat agent system prompt.
function requireChatAgentPromptTemplate(): NonNullable<ReturnType<typeof getProviderPromptTemplate>> {
  const prompt = getProviderPromptTemplate(chatAgentPromptTemplateId);
  if (prompt === undefined || prompt.surfaceId !== "persona.reply_signals.emit.v1") {
    throw new Error("Persona Chat agent prompt template is not registered.");
  }

  return prompt;
}

// Formats recent session messages for direct injection into the tool-loop prompt.
function formatRecentMessages(messages: readonly PersonaChatMessage[], userMessageId: string): string {
  return messages
    .filter((message) => message.id !== userMessageId)
    .slice(-20)
    .map((message) => `${message.sender}: ${message.text}`)
    .join("\n");
}

// Normalizes AIMessage tool calls into a small local shape.
function normalizeToolCalls(message: AIMessage): Array<{ name: string; args: Record<string, unknown>; id: string }> {
  return (message.tool_calls ?? []).map((toolCall, index) => ({
    name: toolCall.name,
    args: isRecord(toolCall.args) ? toolCall.args : {},
    id: toolCall.id ?? `tool_call_${index}`
  }));
}

// Finishes a LangChain retrieval result with normalized trace metadata.
function finishLangChainRetrieval(input: {
  profileBlocks: string[];
  historyBlocks: string[];
  profileBlockIds: Set<string>;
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

// Summarizes rejected model tool arguments for trace output.
function summarizeRejectedArgs(args: unknown): Record<string, unknown> {
  return isRecord(args) ? args : { inputType: typeof args };
}

// Summarizes an error without leaking stack traces.
function summarizeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
}

// Narrows unknown values to records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
