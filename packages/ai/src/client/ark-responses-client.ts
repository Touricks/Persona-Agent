// Shared Ark Responses API client: structured JSON-schema output, function-call tool loops, and a capability probe.
import type { JsonSchemaObject, ReasoningEffort } from "../types";
import { normalizeResponsesBaseUrl, type ArkResponsesClientConfig } from "./config";
import { ArkResponsesClientError } from "./errors";
import {
  extractFunctionToolCalls,
  extractOutputText,
  isRecord,
  parseProviderJsonWithFallback,
  parseResponseBody,
  summarizeProviderErrorBody
} from "./responses-shapes";
import { composeArkCallHooks, type ArkCallTraceEvent, type ArkCallTraceHook } from "./trace";

const defaultTimeoutMs = 300000;
const defaultMaxOutputTokens = 1024;

export interface ArkFunctionToolSchema {
  readonly type: "function";
  readonly name: string;
  readonly description: string;
  readonly parameters: JsonSchemaObject;
  readonly strict: true;
}

export interface ArkStructuredJsonRequest {
  instructions: string;
  providerInput: Record<string, unknown>;
  schemaName: string;
  jsonSchema: JsonSchemaObject;
  reasoningEffort?: ReasoningEffort;
  maxOutputTokens?: number;
  traceContext?: Record<string, unknown>;
}

export interface ArkStructuredJsonResponse {
  responseId: string | null;
  modelRef: string;
  outputText: string;
  outputTextLength: number;
  parsedJson: unknown;
  tokenUsage?: Record<string, unknown>;
  latencyMs: number;
}

export interface ArkToolCallRequest {
  inputItems: readonly Record<string, unknown>[];
  tools?: readonly ArkFunctionToolSchema[];
  toolChoice?: unknown;
  maxOutputTokens?: number;
  thinkingDisabled?: boolean;
  traceContext?: Record<string, unknown>;
}

export interface ArkToolCallResponse {
  responseId: string | null;
  modelRef: string;
  outputText: string;
  functionCalls: ReadonlyArray<{ name: string; args: Record<string, unknown>; callId: string }>;
  providerStatus: string | null;
  tokenUsage: Record<string, unknown> | null;
  latencyMs: number;
}

const functionCallingProbes = new Map<string, Promise<void>>();

export class ArkResponsesClient {
  private readonly config: Required<ArkResponsesClientConfig>;
  private readonly onCall: ArkCallTraceHook | undefined;
  private readonly now: () => Date;

  // Creates a shared Responses transport client with optional per-call trace hooks. onCall accepts either
  // a single hook (historical wiring) or an array of hooks composed into one best-effort fan-out (094: the
  // worker attaches the local JSONL trace and the 087-A model-call recorder to the same client).
  constructor(
    config: ArkResponsesClientConfig,
    hooks: { onCall?: ArkCallTraceHook | readonly ArkCallTraceHook[]; now?: () => Date } = {}
  ) {
    this.config = {
      baseUrl: normalizeResponsesBaseUrl(config.baseUrl),
      endpointId: config.endpointId,
      apiKey: config.apiKey,
      timeoutMs: config.timeoutMs ?? defaultTimeoutMs
    };
    this.onCall = normalizeTraceHooks(hooks.onCall);
    this.now = hooks.now ?? (() => new Date());
  }

  // Calls the endpoint with a strict json_schema text format and returns parsed structured output.
  async generateStructuredJson(request: ArkStructuredJsonRequest): Promise<ArkStructuredJsonResponse> {
    const requestBody: Record<string, unknown> = {
      model: this.config.endpointId,
      store: false,
      stream: false,
      instructions: request.instructions,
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
      reasoning: { effort: request.reasoningEffort ?? "medium" },
      max_output_tokens: request.maxOutputTokens ?? defaultMaxOutputTokens,
      text: {
        format: {
          type: "json_schema",
          name: sanitizeSchemaName(request.schemaName),
          schema: request.jsonSchema,
          strict: true
        }
      }
    };
    const { body, latencyMs } = await this.postResponses(requestBody, request.traceContext);
    const outputText = extractOutputText(body);

    return {
      responseId: typeof body.id === "string" ? body.id : null,
      modelRef: this.config.endpointId,
      outputText,
      outputTextLength: outputText.length,
      parsedJson: parseProviderJsonWithFallback(outputText),
      ...(isRecord(body.usage) ? { tokenUsage: body.usage } : {}),
      latencyMs
    };
  }

  // Calls the endpoint with function tools and returns extracted tool calls plus output text.
  async generateWithTools(request: ArkToolCallRequest): Promise<ArkToolCallResponse> {
    const tools = request.tools ?? [];
    const requestBody: Record<string, unknown> = {
      model: this.config.endpointId,
      store: false,
      stream: false,
      max_output_tokens: request.maxOutputTokens ?? defaultMaxOutputTokens,
      ...(request.thinkingDisabled === false ? {} : { thinking: { type: "disabled" } }),
      ...(tools.length === 0 ? {} : { tools, tool_choice: request.toolChoice ?? "auto" }),
      input: request.inputItems
    };
    const { body, latencyMs } = await this.postResponses(requestBody, request.traceContext);

    return {
      responseId: typeof body.id === "string" ? body.id : null,
      modelRef: this.config.endpointId,
      outputText: extractOutputText(body),
      functionCalls: extractFunctionToolCalls(body),
      providerStatus: typeof body.status === "string" ? body.status : null,
      tokenUsage: isRecord(body.usage) ? body.usage : null,
      latencyMs
    };
  }

  // Verifies once per endpoint that the provider can produce function_call output items.
  async ensureFunctionCallingAvailable(): Promise<void> {
    const probeKey = `${this.config.baseUrl}|${this.config.endpointId}`;
    let probe = functionCallingProbes.get(probeKey);
    if (probe === undefined) {
      probe = this.runFunctionCallingProbe();
      functionCallingProbes.set(probeKey, probe);
    }
    try {
      await probe;
    } catch (error) {
      functionCallingProbes.delete(probeKey);
      throw error;
    }
  }

  // Executes the minimal forced-function-call probe request.
  private async runFunctionCallingProbe(): Promise<void> {
    const result = await this.generateWithTools({
      inputItems: [
        {
          role: "user",
          content: [{ type: "input_text", text: "Call persona_chat_capability_probe with ok=ready." }]
        }
      ],
      tools: [
        {
          type: "function",
          name: "persona_chat_capability_probe",
          description: "Capability probe.",
          parameters: {
            type: "object",
            additionalProperties: false,
            properties: {
              ok: { type: "string" }
            },
            required: ["ok"]
          },
          strict: true
        }
      ],
      toolChoice: "required",
      maxOutputTokens: 256,
      // A capability probe has no workspace owner. This explicit system scope is consumed by the 101
      // workspace capture seam so probes can never become synthetic workspace timeline rows.
      traceContext: { captureScope: "system", probe: "persona_chat_capability_probe" }
    });

    if (result.functionCalls.length === 0) {
      throw new ArkResponsesClientError("Provider did not return a function_call item during Persona Chat probe.", { retryable: false });
    }
  }

  // Posts one Responses API request with timeout, error redaction, and the trace hook.
  private async postResponses(
    requestBody: Record<string, unknown>,
    traceContext: Record<string, unknown> | undefined
  ): Promise<{ body: Record<string, unknown>; latencyMs: number; httpStatus: number }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    const endpointPath = `${this.config.baseUrl.replace(/\/$/u, "")}/responses`;
    let body: Record<string, unknown> | undefined;
    let httpStatus: number | undefined;
    let failure: ArkResponsesClientError | undefined;
    let succeeded = false;
    // This is deliberately the final action before fetch: database insertion, response completion,
    // and hook work must never stand in for actual request dispatch time.
    const startedAt = this.now();
    let completedAt: Date | undefined;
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
      httpStatus = response.status;
      body = parseResponseBody(bodyText);

      if (!response.ok) {
        failure = new ArkResponsesClientError(
          `Provider request failed with HTTP ${response.status}: ${summarizeProviderErrorBody(body)}`,
          { retryable: true, httpStatus: response.status }
        );
      } else if (body.status !== "completed") {
        failure = new ArkResponsesClientError(`Provider response status was '${String(body.status ?? "unknown")}'.`, {
          retryable: true,
          httpStatus: response.status,
          providerStatus: typeof body.status === "string" ? body.status : "unknown"
        });
      } else {
        succeeded = true;
      }
    } catch (error) {
      if (failure === undefined) {
        failure = error instanceof ArkResponsesClientError ? error : new ArkResponsesClientError(error instanceof Error ? error.message : "Provider request failed.");
      }
    } finally {
      // One terminal path emits exactly one event. This covers success, HTTP/provider-status failures,
      // invalid JSON, timeout/abort, and transport failures with the same completedAt/duration invariant.
      completedAt = this.now();
      clearTimeout(timer);
      await this.emitTrace({
        endpointPath,
        startedAt,
        completedAt,
        status: succeeded && failure === undefined ? "succeeded" : "failed",
        ...(httpStatus === undefined ? {} : { httpStatus }),
        requestBody,
        ...(body === undefined ? {} : { responseBody: body }),
        ...(failure === undefined ? {} : { error: failure }),
        traceContext
      });
    }

    if (failure !== undefined) {
      throw failure;
    }
    if (body === undefined || httpStatus === undefined || completedAt === undefined) {
      throw new ArkResponsesClientError("Provider request completed without a terminal response body.");
    }

    return { body, latencyMs: elapsedMs(startedAt, completedAt), httpStatus };
  }

  // Emits one best-effort trace hook event without letting hook failures break the call.
  private async emitTrace(input: {
    endpointPath: string;
    startedAt: Date;
    completedAt: Date;
    status: "succeeded" | "failed";
    httpStatus?: number | undefined;
    requestBody: Record<string, unknown>;
    responseBody?: Record<string, unknown> | undefined;
    error?: Error | undefined;
    traceContext?: Record<string, unknown> | undefined;
  }): Promise<void> {
    if (this.onCall === undefined) {
      return;
    }
    const event: ArkCallTraceEvent = {
      endpointPath: input.endpointPath,
      modelRef: this.config.endpointId,
      startedAt: input.startedAt.toISOString(),
      completedAt: input.completedAt.toISOString(),
      durationMs: elapsedMs(input.startedAt, input.completedAt),
      status: input.status,
      ...(input.httpStatus === undefined ? {} : { httpStatus: input.httpStatus }),
      ...(typeof input.responseBody?.status === "string" ? { providerStatus: input.responseBody.status } : {}),
      providerResponseId: typeof input.responseBody?.id === "string" ? input.responseBody.id : null,
      requestBody: input.requestBody,
      ...(input.responseBody === undefined ? {} : { responseBody: input.responseBody }),
      ...(input.error === undefined
        ? {}
        : { error: { name: input.error.name, message: sanitizeTraceErrorMessage(input.error.message, this.config.apiKey) } }),
      ...(input.traceContext === undefined ? {} : { traceContext: input.traceContext })
    };
    try {
      await this.onCall(event);
    } catch {
      return;
    }
  }
}

// Gives every terminal event one exact duration definition. A mocked clock can move backwards; model
// call duration remains non-negative rather than publishing an invalid negative metric.
function elapsedMs(startedAt: Date, completedAt: Date): number {
  return Math.max(0, completedAt.getTime() - startedAt.getTime());
}

// Trace errors are observable but never a route for provider credentials. Full recursive body redaction
// happens in the S2 capture coordinator; this transport-level pass removes values that can surface in a
// thrown transport error before any hook receives it.
function sanitizeTraceErrorMessage(message: string, configuredApiKey: string): string {
  if (!message.includes("=") && !message.includes(":") && !message.includes("Bearer ") && !message.includes(configuredApiKey)) {
    return message.slice(0, 500);
  }

  return message
    .replaceAll(configuredApiKey, "[REDACTED]")
    .replace(/\bBearer\s+[^\s,;]+/giu, "Bearer [REDACTED]")
    .replace(
      /(["']?(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|api[_-]?key|apiKey|access_token|refresh_token|session_token|id_token|client_secret|secret|password|token|bearer|TEXT_API_KEY|(?:DATABASE|POSTGRES(?:QL)?|REDIS|MYSQL|MONGO(?:DB)?|AMQP)_URL)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/giu,
      "$1[REDACTED]"
    )
    .replace(
      /(\b[A-Z][A-Z0-9_]{0,64}_(?:API_?KEY|SECRET|TOKEN|PASSWORD|COOKIE)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/gu,
      "$1[REDACTED]"
    )
    // Connection diagnostics often include a complete DSN. Treat database/cache/broker URLs as secrets
    // even when they omit an explicit password: they can reveal private topology and credentials.
    .replace(/\b(?:postgres(?:ql)?|redis(?:s)?|mysql(?:s)?|mongodb(?:\+srv)?|amqp(?:s)?):\/\/[^\s'"<>]+/giu, "[REDACTED_CONNECTION_URL]")
    // Catch any non-standard scheme carrying user:password@host credentials before it reaches a hook.
    .replace(/\b(?:https?|wss?|ftp|s3|ssh):\/\/[^/\s:@]+(?::[^@\s/]*)?@[^\s'"<>]+/giu, "[REDACTED_CREDENTIAL_URL]")
    .replace(/\bdata:[^\s,;]+(?:;base64)?,[^\s]+/giu, "[REDACTED_DATA_URL]")
    .slice(0, 500);
}

// Normalizes the onCall option (single hook, hook array, or absent) into one hook or undefined.
function normalizeTraceHooks(onCall: ArkCallTraceHook | readonly ArkCallTraceHook[] | undefined): ArkCallTraceHook | undefined {
  if (onCall === undefined) {
    return undefined;
  }
  if (Array.isArray(onCall)) {
    return onCall.length === 0 ? undefined : composeArkCallHooks(onCall);
  }

  return onCall as ArkCallTraceHook;
}

// Sanitizes registry schema ids into provider-safe json_schema format names.
function sanitizeSchemaName(schemaName: string): string {
  return schemaName.replaceAll(".", "_").replaceAll("-", "_");
}
