// In-package provider boundary for Persona Chat session summaries over the shared Ark Responses
// client. It mirrors the worker's persona-chat-reply provider but lives inside @persona-memory/ai so
// the summary surface stays self-contained and dependency-free: it resolves the active prompt and the
// registered output schema by id, calls the shared transport for a strict JSON summary, and returns a
// paraphrased Chinese scene summary. Trace storage stays with the caller through the generic
// ArkCallTraceHook (the worker passes its local JSONL hook); this package does not own trace files.
import { ActivePromptResolutionError, resolveActivePrompt, resolveActivePromptBinding } from "../active-versions";
import { getProviderResponseSchema, getToolSurface } from "../registry";
import type { JsonSchemaObject, ProviderPromptTemplateEntry } from "../types";
import { ArkResponsesClient } from "./ark-responses-client";
import { loadTextProviderConfig, type TextProviderConfig } from "./config";
import { ArkResponsesClientError } from "./errors";
import { createArkPromptTraceIdentity, type ArkCallTraceHook } from "./trace";

const chatSessionSummarizeSurfaceId = "persona.chat_session.summarize.v1";
const chatSessionSummarizeOutputSchemaId = "schema.persona.chat_session.summarize.output.v1";
const chatSessionSummarizePromptContractId = "persona.chat_session.summarize.contract.paraphrase.v1";
const chatSessionSummarizeSupplyLayoutId = "persona.chat_session.summarize.supply.system_task.v1";

export interface ChatSessionSummarizeMessage {
  speaker: "user" | "persona";
  text: string;
}

export interface ChatSessionSummarizeInput {
  targetRoleDisplayName: string;
  sessionCreatedAt: string;
  sessionTitle?: string;
  messages: ReadonlyArray<ChatSessionSummarizeMessage>;
}

export interface ChatSessionSummarizeResult {
  summaryText: string;
}

export class ChatSessionSummarizeProviderError extends Error {
  readonly retryable: boolean;

  // Creates a provider boundary error with retry classification metadata.
  constructor(message: string, retryable = true) {
    super(message);
    this.name = "ChatSessionSummarizeProviderError";
    this.retryable = retryable;
  }
}

export class ArkChatSessionSummarizeProvider {
  private readonly client: ArkResponsesClient;
  private readonly jsonSchema: JsonSchemaObject;

  // Creates a session summary provider on the shared Responses client, verifying the registered
  // surface posture (provider/trace_only) and output schema before any call; the optional onCall hook
  // is forwarded to the transport so callers own trace persistence.
  constructor(config: TextProviderConfig = loadTextProviderConfig(), hooks: { onCall?: ArkCallTraceHook } = {}) {
    const surface = getToolSurface(chatSessionSummarizeSurfaceId);
    const outputSchema = getProviderResponseSchema(chatSessionSummarizeOutputSchemaId);
    if (surface === undefined || surface.runtime !== "provider" || surface.dbWritePermission !== "trace_only") {
      throw new ChatSessionSummarizeProviderError("Persona Chat session summarize provider surface is not registered.", false);
    }
    if (outputSchema === undefined || outputSchema.surfaceId !== chatSessionSummarizeSurfaceId) {
      throw new ChatSessionSummarizeProviderError("Persona Chat session summarize output schema is not registered.", false);
    }
    this.client = new ArkResponsesClient(config, hooks.onCall === undefined ? {} : { onCall: hooks.onCall });
    this.jsonSchema = outputSchema.jsonSchema;
  }

  // Calls the configured Responses endpoint with the resolved summary prompt and returns the parsed
  // one-paragraph summary text.
  async summarizeChatSession(input: ChatSessionSummarizeInput): Promise<ChatSessionSummarizeResult> {
    const prompt = this.requirePromptTemplate();
    const binding = resolveActivePromptBinding(chatSessionSummarizeSurfaceId);
    const providerInput = buildProviderInput(input);
    const instructions = `${prompt.systemPrompt}\n\n${prompt.taskPrompt}`;
    let result: Awaited<ReturnType<ArkResponsesClient["generateStructuredJson"]>>;
    try {
      result = await this.client.generateStructuredJson({
        instructions,
        providerInput,
        schemaName: chatSessionSummarizeOutputSchemaId,
        jsonSchema: this.jsonSchema,
        reasoningEffort: "low",
        // doubao reasoning consumes output tokens before the JSON answer (E1 judge lesson):
        // 512 starved real calls into providerStatus 'incomplete'. 4096 leaves ample headroom
        // for a one-paragraph Chinese summary plus reasoning.
        maxOutputTokens: 4096,
        traceContext: {
          ...createArkPromptTraceIdentity({
            prompt,
            providerSurfaceId: chatSessionSummarizeSurfaceId,
            promptContractId: chatSessionSummarizePromptContractId,
            supplyLayoutId: chatSessionSummarizeSupplyLayoutId,
            responseSchemaId: chatSessionSummarizeOutputSchemaId
          }),
          jsonSchemaId: chatSessionSummarizeOutputSchemaId,
          ...(binding.inputSchemaId === undefined ? {} : { inputSchemaId: binding.inputSchemaId }),
        }
      });
    } catch (error) {
      if (error instanceof ArkResponsesClientError) {
        throw new ChatSessionSummarizeProviderError(error.message, error.retryable);
      }

      throw new ChatSessionSummarizeProviderError(error instanceof Error ? error.message : "Provider request failed.", true);
    }

    return { summaryText: parseSummaryText(result.parsedJson) };
  }

  // Resolves the active session summary prompt template, honoring AI_PROMPT_OVERRIDES.
  private requirePromptTemplate(): ProviderPromptTemplateEntry {
    try {
      return resolveActivePrompt(chatSessionSummarizeSurfaceId);
    } catch (error) {
      if (error instanceof ActivePromptResolutionError) {
        throw new ChatSessionSummarizeProviderError(error.message, false);
      }

      throw new ChatSessionSummarizeProviderError("Persona Chat session summarize prompt template is not registered.", false);
    }
  }
}

// Shapes the typed input into the closed model-facing provider payload, dropping an absent title.
function buildProviderInput(input: ChatSessionSummarizeInput): Record<string, unknown> {
  return {
    targetRoleDisplayName: input.targetRoleDisplayName,
    sessionCreatedAt: input.sessionCreatedAt,
    ...(input.sessionTitle === undefined ? {} : { sessionTitle: input.sessionTitle }),
    messages: input.messages.map((message) => ({ speaker: message.speaker, text: message.text }))
  };
}

// Parses the provider JSON through the single-field summary contract, rejecting empty summaries.
function parseSummaryText(parsedJson: unknown): string {
  if (typeof parsedJson === "object" && parsedJson !== null && !Array.isArray(parsedJson)) {
    const summary = (parsedJson as Record<string, unknown>).summary;
    if (typeof summary === "string" && summary.trim().length > 0) {
      return summary;
    }
  }

  throw new ChatSessionSummarizeProviderError("Provider session summary output missing a non-empty summary string.", false);
}
