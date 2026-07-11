// External provider boundary for profile extraction over the shared AI Responses client.
import type { JsonSchemaObject, ReasoningEffort } from "@persona-memory/ai";
import {
  ArkResponsesClient,
  loadTextProviderConfig,
  type TextProviderConfig
} from "@persona-memory/ai/client";
import {
  loadLocalModelCallTraceConfig,
  type LocalModelCallTraceConfig
} from "./local-model-call-trace";
import { createLocalTraceArkCallHook } from "./provider-trace-hook";

export { loadTextProviderConfig };
export type { TextProviderConfig };

const defaultExtractionMaxOutputTokens = 2048;

export interface ProfileExtractionProviderRequest {
  systemPrompt: string;
  taskPrompt: string;
  jsonSchemaId: string;
  jsonSchema: JsonSchemaObject;
  policyVersion?: string;
  promptTemplateId?: string;
  providerInput: Record<string, unknown>;
  providerSurfaceId?: string;
  maxOutputTokens?: number;
  reasoningEffort?: ReasoningEffort;
}

export interface ProfileExtractionProviderResponse {
  responseId: string | null;
  modelRef: string;
  parsedJson: unknown;
  outputTextLength: number;
  redactedResponse: Record<string, unknown>;
  tokenUsage?: Record<string, unknown>;
  latencyMs: number;
}

export interface ProfileExtractionProvider {
  generateProfileExtraction(request: ProfileExtractionProviderRequest): Promise<ProfileExtractionProviderResponse>;
}

export class ProfileExtractionProviderError extends Error {
  // Creates a provider boundary error with a redacted message.
  constructor(message: string) {
    super(message);
    this.name = "ProfileExtractionProviderError";
  }
}

export class ResponsesProfileExtractionProvider implements ProfileExtractionProvider {
  private readonly client: ArkResponsesClient;
  private readonly defaultReasoningEffort: ReasoningEffort;

  // Creates a profile extraction provider on the shared Responses client with local JSONL tracing.
  // defaultReasoningEffort (092 slice 1, env PROFILE_EXTRACTION_REASONING_EFFORT) is the fallback used
  // only when a request omits reasoningEffort; the extraction service normally supplies the per-section
  // budget effort explicitly.
  constructor(
    config: TextProviderConfig,
    localTraceConfig: LocalModelCallTraceConfig = loadLocalModelCallTraceConfig(),
    defaultReasoningEffort: ReasoningEffort = "medium"
  ) {
    this.client = new ArkResponsesClient(config, { onCall: createLocalTraceArkCallHook(localTraceConfig) });
    this.defaultReasoningEffort = defaultReasoningEffort;
  }

  // Calls the configured Responses API endpoint and returns parsed provider output.
  async generateProfileExtraction(request: ProfileExtractionProviderRequest): Promise<ProfileExtractionProviderResponse> {
    try {
      const result = await this.client.generateStructuredJson({
        instructions: `${request.systemPrompt}\n\n${request.taskPrompt}`,
        providerInput: request.providerInput,
        schemaName: request.jsonSchemaId,
        jsonSchema: request.jsonSchema,
        reasoningEffort: request.reasoningEffort ?? this.defaultReasoningEffort,
        maxOutputTokens: request.maxOutputTokens ?? defaultExtractionMaxOutputTokens,
        traceContext: {
          jsonSchemaId: request.jsonSchemaId,
          ...(request.policyVersion === undefined ? {} : { policyVersion: request.policyVersion }),
          ...(request.promptTemplateId === undefined ? {} : { promptTemplateId: request.promptTemplateId }),
          ...(request.providerSurfaceId === undefined ? {} : { providerSurfaceId: request.providerSurfaceId })
        }
      });

      return {
        responseId: result.responseId,
        modelRef: result.modelRef,
        parsedJson: result.parsedJson,
        outputTextLength: result.outputTextLength,
        redactedResponse: {
          responseId: result.responseId,
          status: "completed",
          outputTextLength: result.outputTextLength
        },
        ...(result.tokenUsage === undefined ? {} : { tokenUsage: result.tokenUsage }),
        latencyMs: result.latencyMs
      };
    } catch (error) {
      throw new ProfileExtractionProviderError(error instanceof Error ? error.message : "Provider request failed.");
    }
  }
}
