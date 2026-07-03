// In-memory trace bridge for Persona Chat LangChain tool-loop events.
import type { PersonaChatReplyPersistenceToolCallInput } from "../orchestrator";

export type PersonaChatAgentStrategy = "fixed" | "langchain";
export type PersonaChatAgentStopReason = "completed" | "max_rounds" | "fallback" | "already_completed";

export interface PersonaChatAgentRunSummary {
  strategy: PersonaChatAgentStrategy;
  rounds: number;
  stopReason: PersonaChatAgentStopReason;
  fallbackReason?: string;
}

export class PersonaChatTraceBuffer {
  private readonly toolCalls: PersonaChatReplyPersistenceToolCallInput[] = [];

  // Appends a normalized tool-call trace row to the in-memory buffer.
  append(toolCall: PersonaChatReplyPersistenceToolCallInput): void {
    this.toolCalls.push(toolCall);
  }

  // Returns buffered tool-call rows in the exact observed execution order.
  drain(): PersonaChatReplyPersistenceToolCallInput[] {
    return [...this.toolCalls];
  }
}

// Creates the trace metadata saved on the immutable persona_chat_traces row.
export function createAgentRunSummary(input: {
  strategy: PersonaChatAgentStrategy;
  rounds: number;
  stopReason: PersonaChatAgentStopReason;
  fallbackReason?: string;
}): PersonaChatAgentRunSummary {
  return {
    strategy: input.strategy,
    rounds: input.rounds,
    stopReason: input.stopReason,
    ...(input.fallbackReason === undefined ? {} : { fallbackReason: input.fallbackReason })
  };
}
