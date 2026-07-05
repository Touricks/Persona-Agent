// Pure helpers shared by the Persona Chat retrieval loop and the ProfileBuild extraction loop
// (roadmap B5: structure is copied between the loops, pure functions are shared, code is not).
import type { AIMessage } from "@langchain/core/messages";

// Normalizes AIMessage tool calls into a small local shape.
export function normalizeToolCalls(message: AIMessage): Array<{ name: string; args: Record<string, unknown>; id: string }> {
  return (message.tool_calls ?? []).map((toolCall, index) => ({
    name: toolCall.name,
    args: isRecord(toolCall.args) ? toolCall.args : {},
    id: toolCall.id ?? `tool_call_${index}`
  }));
}

// Summarizes rejected model tool arguments for trace output.
export function summarizeRejectedArgs(args: unknown): Record<string, unknown> {
  return isRecord(args) ? args : { inputType: typeof args };
}

// Summarizes an error without leaking stack traces.
export function summarizeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
}

// Narrows unknown values to records.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
