// External provider boundary for LLM profile merge decisions over the shared AI Responses client.
import type { JsonSchemaObject } from "@persona-memory/ai";
import { ArkResponsesClient, type TextProviderConfig } from "@persona-memory/ai/client";
import {
  loadLocalModelCallTraceConfig,
  type LocalModelCallTraceConfig
} from "./local-model-call-trace";
import { createLocalTraceArkCallHook } from "./provider-trace-hook";

const defaultMergeMaxOutputTokens = 8192;

export interface ProfileMergeProviderRequest {
  systemPrompt: string;
  taskPrompt: string;
  jsonSchemaId: string;
  jsonSchema: JsonSchemaObject;
  policyVersion?: string;
  promptTemplateId?: string;
  providerInput: Record<string, unknown>;
  providerSurfaceId?: string;
  maxOutputTokens?: number;
}

export interface ProfileMergeProviderResponse {
  responseId: string | null;
  modelRef: string;
  parsedJson: unknown;
  outputTextLength: number;
  redactedResponse: Record<string, unknown>;
  tokenUsage?: Record<string, unknown>;
  latencyMs: number;
}

export interface ProfileMergeProvider {
  generateProfileMergeDecisions(request: ProfileMergeProviderRequest): Promise<ProfileMergeProviderResponse>;
}

export class ProfileMergeProviderError extends Error {
  // Creates a provider boundary error with a redacted message.
  constructor(message: string) {
    super(message);
    this.name = "ProfileMergeProviderError";
  }
}

export class ResponsesProfileMergeProvider implements ProfileMergeProvider {
  private readonly client: ArkResponsesClient;

  // Creates a profile merge provider on the shared Responses client with local JSONL tracing.
  constructor(config: TextProviderConfig, localTraceConfig: LocalModelCallTraceConfig = loadLocalModelCallTraceConfig()) {
    this.client = new ArkResponsesClient(config, { onCall: createLocalTraceArkCallHook(localTraceConfig) });
  }

  // Calls the configured Responses API endpoint and returns parsed merge-decision output.
  async generateProfileMergeDecisions(request: ProfileMergeProviderRequest): Promise<ProfileMergeProviderResponse> {
    try {
      const result = await this.client.generateStructuredJson({
        instructions: `${request.systemPrompt}\n\n${request.taskPrompt}`,
        providerInput: request.providerInput,
        schemaName: request.jsonSchemaId,
        jsonSchema: request.jsonSchema,
        reasoningEffort: "minimal",
        maxOutputTokens: request.maxOutputTokens ?? defaultMergeMaxOutputTokens,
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
      throw new ProfileMergeProviderError(error instanceof Error ? error.message : "Provider request failed.");
    }
  }
}
