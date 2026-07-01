// External provider boundary and Responses API client for profile extraction.
import type { JsonSchemaObject } from "@persona-memory/provider-surface";
import {
  appendLocalModelCallTrace,
  loadLocalModelCallTraceConfig,
  type LocalModelCallTraceConfig
} from "./local-model-call-trace";

const defaultProviderTimeoutMs = 300000;

export interface TextProviderConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
  timeoutMs?: number;
}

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
  private readonly config: TextProviderConfig;
  private readonly localTraceConfig: LocalModelCallTraceConfig;

  // Creates a Responses API profile extraction provider.
  constructor(config: TextProviderConfig, localTraceConfig: LocalModelCallTraceConfig = loadLocalModelCallTraceConfig()) {
    this.config = {
      ...config,
      baseUrl: normalizeResponsesBaseUrl(config.baseUrl)
    };
    this.localTraceConfig = localTraceConfig;
  }

  // Calls the configured Responses API endpoint and returns parsed provider output.
  async generateProfileExtraction(request: ProfileExtractionProviderRequest): Promise<ProfileExtractionProviderResponse> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? defaultProviderTimeoutMs);
    const requestBody = buildResponsesRequestBody(this.config.endpointId, request);
    const endpointPath = `${this.config.baseUrl.replace(/\/$/, "")}/responses`;
    let traceWritten = false;
    try {
      const response = await fetch(endpointPath, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      const bodyText = await response.text();
      const latencyMs = Date.now() - startedAt;
      const body = parseResponseBody(bodyText);

      if (!response.ok) {
        await this.writeProviderLocalTrace({
          endpointPath,
          httpStatus: response.status,
          request,
          requestBody,
          responseBody: body,
          startedAt,
          status: "failed"
        });
        traceWritten = true;
        throw new ProfileExtractionProviderError(`Provider request failed with HTTP ${response.status}.`);
      }
      if (body.status !== "completed") {
        await this.writeProviderLocalTrace({
          endpointPath,
          httpStatus: response.status,
          request,
          requestBody,
          responseBody: body,
          startedAt,
          status: "failed"
        });
        traceWritten = true;
        throw new ProfileExtractionProviderError(`Provider response status was '${body.status ?? "unknown"}'.`);
      }

      const outputText = extractOutputText(body);
      const parsedJson = parseProviderJson(outputText);
      await this.writeProviderLocalTrace({
        endpointPath,
        httpStatus: response.status,
        request,
        requestBody,
        responseBody: body,
        startedAt,
        status: "succeeded"
      });
      traceWritten = true;

      return {
        responseId: typeof body.id === "string" ? body.id : null,
        modelRef: this.config.endpointId,
        parsedJson,
        outputTextLength: outputText.length,
        redactedResponse: {
          responseId: typeof body.id === "string" ? body.id : null,
          status: body.status,
          outputTextLength: outputText.length
        },
        ...(isRecord(body.usage) ? { tokenUsage: body.usage } : {}),
        latencyMs
      };
    } catch (error) {
      if (!traceWritten) {
        await this.writeProviderLocalTrace({
          endpointPath,
          error,
          request,
          requestBody,
          startedAt,
          status: "failed"
        });
      }
      if (error instanceof ProfileExtractionProviderError) {
        throw error;
      }

      throw new ProfileExtractionProviderError(error instanceof Error ? error.message : "Provider request failed.");
    } finally {
      clearTimeout(timer);
    }
  }

  // Writes a best-effort local JSONL provider call trace when local tracing is enabled.
  private async writeProviderLocalTrace(input: {
    endpointPath: string;
    error?: unknown;
    httpStatus?: number;
    request: ProfileExtractionProviderRequest;
    requestBody: Record<string, unknown>;
    responseBody?: Record<string, unknown>;
    startedAt: number;
    status: "succeeded" | "failed";
  }): Promise<void> {
    try {
      await appendLocalModelCallTrace(this.localTraceConfig, {
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - input.startedAt,
        endpointPath: input.endpointPath,
        ...(input.error instanceof Error ? { error: { name: input.error.name, message: input.error.message.slice(0, 500) } } : {}),
        ...(input.httpStatus === undefined ? {} : { httpStatus: input.httpStatus }),
        jsonSchemaId: input.request.jsonSchemaId,
        modelRef: this.config.endpointId,
        ...(input.request.policyVersion === undefined ? {} : { policyVersion: input.request.policyVersion }),
        ...(input.request.promptTemplateId === undefined ? {} : { promptTemplateId: input.request.promptTemplateId }),
        providerResponseId:
          input.responseBody !== undefined && typeof input.responseBody.id === "string" ? input.responseBody.id : null,
        ...(typeof input.responseBody?.status === "string" ? { providerStatus: input.responseBody.status } : {}),
        ...(input.request.providerSurfaceId === undefined ? {} : { providerSurfaceId: input.request.providerSurfaceId }),
        request: input.requestBody,
        ...(input.responseBody === undefined ? {} : { response: input.responseBody }),
        status: input.status,
        traceKind: "external_model_call"
      });
    } catch {
      return;
    }
  }
}

// Loads provider config from an environment object without exposing secret values.
export function loadTextProviderConfig(env: Record<string, string | undefined> = process.env): TextProviderConfig {
  const baseUrl = env.TEXT_BASE_URL === undefined ? undefined : normalizeResponsesBaseUrl(env.TEXT_BASE_URL);
  const endpointId = env.TEXT_ENDPOINT_ID;
  const apiKey = env.TEXT_API_KEY;
  const timeoutMs = parseOptionalPositiveInteger(env.TEXT_TIMEOUT_MS);
  const missing = [
    ["TEXT_BASE_URL", baseUrl],
    ["TEXT_ENDPOINT_ID", endpointId],
    ["TEXT_API_KEY", apiKey]
  ]
    .filter(([, value]) => value === undefined || value === "")
    .map(([key]) => key);

  if (missing.length > 0 || baseUrl === undefined || endpointId === undefined || apiKey === undefined) {
    throw new ProfileExtractionProviderError(`Missing provider config: ${missing.join(", ")}.`);
  }

  return {
    baseUrl,
    endpointId,
    apiKey,
    ...(timeoutMs === undefined ? {} : { timeoutMs })
  };
}

// Normalizes docs/reference TEXT_BASE_URL values before appending /responses.
function normalizeResponsesBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/responses\/?$/u, "").replace(/\/$/u, "");
}

// Parses optional positive integer environment values.
function parseOptionalPositiveInteger(value: string | undefined): number | undefined {
  if (value === undefined || value.trim().length === 0) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

// Builds the OpenAI-compatible Responses API JSON-schema request body.
function buildResponsesRequestBody(endpointId: string, request: ProfileExtractionProviderRequest): Record<string, unknown> {
  return {
    model: endpointId,
    store: false,
    stream: false,
    instructions: `${request.systemPrompt}\n\n${request.taskPrompt}`,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(request.providerInput)
          }
        ]
      }
    ],
    reasoning: { effort: "minimal" },
    max_output_tokens: request.maxOutputTokens ?? 2048,
    text: {
      format: {
        type: "json_schema",
        name: request.jsonSchemaId.replaceAll(".", "_").replaceAll("-", "_"),
        schema: request.jsonSchema,
        strict: true
      }
    }
  };
}

// Parses a provider response body into a record.
function parseResponseBody(bodyText: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(bodyText);
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new ProfileExtractionProviderError("Provider response was not valid JSON.");
  }
}

// Extracts final output text from Responses API output arrays.
function extractOutputText(body: Record<string, unknown>): string {
  if (typeof body.output_text === "string" && body.output_text.length > 0) {
    return body.output_text;
  }

  const output = Array.isArray(body.output) ? body.output : [];
  return output
    .filter(isRecord)
    .filter((item) => item.type === "message")
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .filter(isRecord)
    .filter((content) => content.type === "output_text")
    .map((content) => (typeof content.text === "string" ? content.text : ""))
    .join("");
}

// Parses the provider output text as JSON while preserving invalid content for schema rejection.
function parseProviderJson(outputText: string): unknown {
  try {
    return JSON.parse(outputText);
  } catch {
    return { invalidProviderJson: outputText.slice(0, 500) };
  }
}

// Narrows unknown values to records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
