// External provider boundary for LLM profile merge decisions over the shared AI Responses client.
import type { JsonSchemaObject, ReasoningEffort } from "@persona-memory/ai";
import {
  ArkResponsesClient,
  ArkResponsesClientError,
  type ArkCallTraceHook,
  type ArkPromptTraceIdentity,
  type TextProviderConfig
} from "@persona-memory/ai/client";

// 094 S1 / 087/091 D4: reasoning tokens are counted inside max_output_tokens, so the medium-effort merge
// (6.2k–10.6k reasoning tokens on doubao-seed-2-1-pro over the full document + observations) burned through
// the old 8192 ceiling before emitting any JSON and truncated (provider status=incomplete). 16384 matches
// the extraction-side budget (B4) so the deeper reasoning does not starve the merge-decision output.
export const defaultMergeMaxOutputTokens = 16384;

// 094 S1: named escalation ceiling for the truncation-class retry — a truncated first attempt is a
// deterministic byte-identical replay unless the budget grows, so the second attempt doubles it.
export const truncationRetryMaxOutputTokens = defaultMergeMaxOutputTokens * 2;

export interface ProfileMergeProviderRequest {
  systemPrompt: string;
  taskPrompt: string;
  jsonSchemaId: string;
  jsonSchema: JsonSchemaObject;
  policyVersion?: string;
  promptTemplateId?: string;
  providerInput: Record<string, unknown>;
  providerSurfaceId?: string;
  promptIdentity?: ArkPromptTraceIdentity;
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
  // Machine-discernible provider status (e.g. "incomplete") carried up from the transport error so the
  // merge service never string-matches error.message to classify a truncation (094 S1).
  readonly providerStatus?: string;
  // True when the provider truncated before emitting the JSON output (Responses status !== "completed",
  // observed as "incomplete"); the merge service escalates max_output_tokens on the next attempt.
  readonly truncated: boolean;

  // Creates a provider boundary error with a redacted message and structured truncation classification.
  constructor(message: string, options: { providerStatus?: string; truncated?: boolean } = {}) {
    super(message);
    this.name = "ProfileMergeProviderError";
    if (options.providerStatus !== undefined) {
      this.providerStatus = options.providerStatus;
    }
    this.truncated = options.truncated ?? false;
  }
}

export class ResponsesProfileMergeProvider implements ProfileMergeProvider {
  private readonly client: ArkResponsesClient;
  private readonly reasoningEffort: ReasoningEffort;

  // Creates a profile merge provider on the shared Responses client. The second constructor argument
  // remains positional compatibility only; it no longer enables the retired local JSONL producer.
  // reasoningEffort (094 slice 1, env PROFILE_MERGE_REASONING_EFFORT) defaults to medium (091/D4).
  constructor(
    config: TextProviderConfig,
    _retiredLocalTraceConfig: unknown = undefined,
    reasoningEffort: ReasoningEffort = "medium",
    modelCallTraceHook?: ArkCallTraceHook
  ) {
    this.client = new ArkResponsesClient(config, {
      ...(modelCallTraceHook === undefined ? {} : { onCall: modelCallTraceHook })
    });
    this.reasoningEffort = reasoningEffort;
  }

  // Calls the configured Responses API endpoint and returns parsed merge-decision output.
  async generateProfileMergeDecisions(request: ProfileMergeProviderRequest): Promise<ProfileMergeProviderResponse> {
    try {
      const result = await this.client.generateStructuredJson({
        instructions: `${request.systemPrompt}\n\n${request.taskPrompt}`,
        providerInput: request.providerInput,
        schemaName: request.jsonSchemaId,
        jsonSchema: request.jsonSchema,
        reasoningEffort: this.reasoningEffort,
        maxOutputTokens: request.maxOutputTokens ?? defaultMergeMaxOutputTokens,
        traceContext: {
          ...(request.promptIdentity === undefined ? {} : request.promptIdentity),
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
      if (error instanceof ArkResponsesClientError) {
        const providerStatus = error.providerStatus;
        throw new ProfileMergeProviderError(error.message, {
          ...(providerStatus === undefined ? {} : { providerStatus }),
          // A non-"completed" Responses status (observed as "incomplete") means the reasoning burned the
          // output budget before the JSON was emitted — a truncation the next attempt can escalate past.
          truncated: providerStatus !== undefined && providerStatus !== "completed"
        });
      }
      throw new ProfileMergeProviderError(error instanceof Error ? error.message : "Provider request failed.");
    }
  }
}
