// Bounded ProfileBuild per-section extraction loop (B5). Structure copied from the Persona Chat
// retrieval loop (chat code untouched); pure helpers shared via langchain/shared. The loop owns one
// section: dry-run verification feedback rides back as ToolMessages (T4 error-feedback in the loop),
// the terminal round forces emit_profile_section_signals via tool_choice, and the model never
// decides acceptance — authoritative verification stays in the worker after the loop returns.
// Cache-prefix discipline (ADR-012 §3): the system message and the leading canonical payload are
// byte-identical across the five section loops; only the appended guidance differs. Tool calls are
// executed sequentially (no parallel tool execution) so trace order stays deterministic.
import { BaseMessage, HumanMessage, SystemMessage, ToolMessage, type AIMessage } from "@langchain/core/messages";
import { resolveActivePrompt, type ProviderPromptTemplateEntry } from "@persona-memory/ai";
import type { ProfileSection, ProfileSectionExtractionEmit } from "@persona-memory/contracts";
import { normalizeToolCalls, summarizeError, summarizeRejectedArgs } from "../langchain/shared";
import {
  appendRejectedUnknownProfileBuildToolCall,
  createProfileBuildLangChainTools,
  createProfileBuildProviderToolSchemas,
  type ProfileBuildProviderToolSchema
} from "./tools";
import { ProfileBuildTraceBuffer } from "./trace-buffer";
import {
  ProfileBuildAgentProviderError,
  ProfileBuildCapabilityProbeError,
  type ProfileBuildAgentTokenUsage,
  type ProfileSectionAgentResult,
  type ProfileSectionAgentRunSummary,
  type ProfileSectionDryRunVerifier
} from "./types";

const emitToolName = "emit_profile_section_signals";
const emitSurfaceId = "profile.extract.section_signals.emit.v1";
const maxInvalidToolCalls = 2;

export interface ProfileBuildLangChainModel {
  ensureFunctionCallingAvailable?: () => Promise<void>;
  invoke(
    messages: BaseMessage[],
    options: {
      tools: readonly ProfileBuildProviderToolSchema[];
      tool_choice: "auto" | typeof emitToolName;
      maxOutputTokens: number;
    }
  ): Promise<AIMessage>;
}

export interface RunProfileSectionAgentInput {
  model: ProfileBuildLangChainModel;
  verifier: ProfileSectionDryRunVerifier;
  section: ProfileSection;
  // JSON-serialized shared canonical payload (messages block first) — byte-identical across sections.
  payloadText: string;
  sectionGuidance: string;
  maxToolRounds: number;
  nonFinalMaxOutputTokens?: number;
  finalMaxOutputTokens?: number;
}

// Runs the bounded per-section extraction loop and returns the terminal emit/state for the worker.
export async function runProfileSectionAgent(input: RunProfileSectionAgentInput): Promise<ProfileSectionAgentResult> {
  try {
    await input.model.ensureFunctionCallingAvailable?.();
  } catch (error) {
    throw new ProfileBuildCapabilityProbeError(summarizeError(error));
  }

  const traceBuffer = new ProfileBuildTraceBuffer();
  const tools = createProfileBuildLangChainTools({ section: input.section, verifier: input.verifier, traceBuffer });
  const providerTools = createProfileBuildProviderToolSchemas(tools);
  const messages: BaseMessage[] = buildLoopMessages(input);
  const tokenUsage = emptyTokenUsage();
  const startedAt = Date.now();
  let invalidToolCallCount = 0;

  for (let round = 1; round <= input.maxToolRounds; round += 1) {
    const isFinalRound = round === input.maxToolRounds;
    let response: AIMessage;
    try {
      response = await input.model.invoke(messages, {
        tools: providerTools,
        tool_choice: isFinalRound ? emitToolName : "auto",
        maxOutputTokens: isFinalRound ? (input.finalMaxOutputTokens ?? 8192) : (input.nonFinalMaxOutputTokens ?? 4096)
      });
    } catch (error) {
      throw new ProfileBuildAgentProviderError(summarizeError(error), {
        toolCalls: traceBuffer.drain(),
        rounds: round,
        tokenUsage
      });
    }
    accumulateTokenUsage(tokenUsage, response);
    messages.push(response);
    const toolCalls = normalizeToolCalls(response);
    if (toolCalls.length === 0) {
      continue;
    }

    // Sequential execution keeps the persisted per-section trace order deterministic (no parallel
    // tool calls, aligned with the chat P3 decision).
    for (const toolCall of toolCalls) {
      const tool = tools.find((entry) => entry.name === toolCall.name);
      if (tool === undefined) {
        appendRejectedUnknownProfileBuildToolCall(traceBuffer, toolCall.name, toolCall.args);
        invalidToolCallCount += 1;
        messages.push(
          new ToolMessage({
            content: `Tool '${toolCall.name}' is not available. Use only verify_section_candidates_dryrun and emit_profile_section_signals.`,
            name: toolCall.name,
            tool_call_id: toolCall.id
          })
        );
        if (invalidToolCallCount > maxInvalidToolCalls) {
          return finishAgentRun(input.section, traceBuffer, round, invalidToolCallCount, tokenUsage, startedAt, {
            sectionStatus: "failed_validation",
            stopReason: "fallback",
            fallbackReason: `unknown_tool:${toolCall.name}`
          });
        }
        continue;
      }

      try {
        const output = await tool.call(toolCall.args);
        messages.push(new ToolMessage({ content: output.content, name: tool.name, tool_call_id: toolCall.id }));
        if (output.emit !== undefined) {
          return finishAgentRunWithEmit(input.section, traceBuffer, round, invalidToolCallCount, tokenUsage, startedAt, output.emit);
        }
      } catch (error) {
        invalidToolCallCount += 1;
        traceBuffer.append({
          toolName: tool.name,
          toolKind: tool.name === emitToolName ? "extract_emit" : "extract_verify",
          inputSummary: summarizeRejectedArgs(toolCall.args),
          outputSummary: { error: summarizeError(error), attempt: invalidToolCallCount },
          status: "rejected"
        });
        messages.push(
          new ToolMessage({
            content: `Tool input rejected: ${summarizeError(error)}. Fix the input per the message; a rejected candidate is not a dropped fact — repair it per the remediation guidance instead of deleting it.`,
            name: tool.name,
            tool_call_id: toolCall.id
          })
        );
        if (invalidToolCallCount > maxInvalidToolCalls) {
          return finishAgentRun(input.section, traceBuffer, round, invalidToolCallCount, tokenUsage, startedAt, {
            sectionStatus: "failed_validation",
            stopReason: "fallback",
            fallbackReason: `tool_input_rejected:${tool.name}`
          });
        }
      }
    }
  }

  return finishAgentRun(input.section, traceBuffer, input.maxToolRounds, invalidToolCallCount, tokenUsage, startedAt, {
    sectionStatus: "failed_validation",
    stopReason: "max_rounds",
    fallbackReason: "max_rounds_without_valid_emit"
  });
}

// Builds the loop message list: byte-identical system prompt, then the shared payload with the
// per-section guidance appended at the end of the user input (never ahead of the payload).
function buildLoopMessages(input: RunProfileSectionAgentInput): BaseMessage[] {
  const prompt = requireSectionPromptTemplate();
  return [
    new SystemMessage(`${prompt.systemPrompt}\n\n${prompt.taskPrompt}`),
    new HumanMessage(
      [
        input.payloadText,
        "",
        "Section guidance (the only section-specific content in this request):",
        input.sectionGuidance,
        "",
        "Workflow: optionally call verify_section_candidates_dryrun to pre-check draft candidates (echo the pinned section), then call emit_profile_section_signals exactly once with the final result. Dry-run acceptance is not a final guarantee; a rejected candidate should be repaired per its remediationHint (binding/role hard rules mean swap evidence or drop the pointer), not silently deleted."
      ].join("\n")
    )
  ];
}

// Resolves the active per-section extraction prompt, honoring AI_PROMPT_OVERRIDES.
function requireSectionPromptTemplate(): ProviderPromptTemplateEntry {
  return resolveActivePrompt(emitSurfaceId);
}

// Finishes an agent run that ended with a valid emit.
function finishAgentRunWithEmit(
  section: ProfileSection,
  traceBuffer: ProfileBuildTraceBuffer,
  rounds: number,
  invalidToolCallCount: number,
  tokenUsage: ProfileBuildAgentTokenUsage,
  startedAt: number,
  emit: ProfileSectionExtractionEmit
): ProfileSectionAgentResult {
  const isEmpty = emit.noEvidence === true;
  return {
    emit,
    sectionStatus: isEmpty ? "empty_no_evidence" : "extracted",
    run: buildRunSummary(section, rounds, isEmpty ? "empty" : "completed"),
    toolCalls: traceBuffer.drain(),
    invalidToolCallCount,
    tokenUsage,
    latencyMs: Date.now() - startedAt
  };
}

// Finishes an agent run without a valid emit (validation-terminal outcomes).
function finishAgentRun(
  section: ProfileSection,
  traceBuffer: ProfileBuildTraceBuffer,
  rounds: number,
  invalidToolCallCount: number,
  tokenUsage: ProfileBuildAgentTokenUsage,
  startedAt: number,
  outcome: {
    sectionStatus: "failed_validation";
    stopReason: ProfileSectionAgentRunSummary["stopReason"];
    fallbackReason: string;
  }
): ProfileSectionAgentResult {
  return {
    sectionStatus: outcome.sectionStatus,
    run: buildRunSummary(section, rounds, outcome.stopReason, outcome.fallbackReason),
    toolCalls: traceBuffer.drain(),
    invalidToolCallCount,
    tokenUsage,
    latencyMs: Date.now() - startedAt
  };
}

// Creates a zeroed raw-sum token usage accumulator.
function emptyTokenUsage(): ProfileBuildAgentTokenUsage {
  return { input_tokens: 0, output_tokens: 0, total_tokens: 0, input_tokens_details: { cached_tokens: 0 } };
}

// Accumulates one round's provider usage (from the model adapter's response metadata) into the sums.
function accumulateTokenUsage(target: ProfileBuildAgentTokenUsage, response: AIMessage): void {
  const usage = (response.response_metadata as Record<string, unknown> | undefined)?.usage;
  if (typeof usage !== "object" || usage === null) {
    return;
  }
  const record = usage as Record<string, unknown>;
  target.input_tokens += readCount(record.input_tokens);
  target.output_tokens += readCount(record.output_tokens);
  target.total_tokens += readCount(record.total_tokens);
  const details = record.input_tokens_details;
  if (typeof details === "object" && details !== null) {
    target.input_tokens_details.cached_tokens += readCount((details as Record<string, unknown>).cached_tokens);
  }
}

// Reads a non-negative integer usage counter from an untyped provider record.
function readCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

// Builds the run summary trace metadata for one per-section loop.
function buildRunSummary(
  section: ProfileSection,
  rounds: number,
  stopReason: ProfileSectionAgentRunSummary["stopReason"],
  fallbackReason?: string
): ProfileSectionAgentRunSummary {
  return {
    strategy: "langchain",
    section,
    rounds,
    stopReason,
    ...(fallbackReason === undefined ? {} : { fallbackReason })
  };
}
