// External provider boundary and Responses API client for Persona Chat final replies.
import {
  personaChatFinalOutputSchema,
  personaReplyGenerateInputSchema,
  type PersonaChatFinalOutput,
  type PersonaReplyGenerateInput
} from "@persona-memory/contracts";
import {
  getProviderPromptTemplate,
  getProviderResponseSchema,
  getToolSurface,
  type JsonSchemaObject
} from "@persona-memory/provider-surface";
import {
  appendLocalModelCallTrace,
  loadLocalModelCallTraceConfig,
  type LocalModelCallTraceConfig
} from "./local-model-call-trace";
import { loadTextProviderConfig, type TextProviderConfig } from "./profile-extraction-provider";

const defaultProviderTimeoutMs = 300000;
const personaReplySurfaceId = "persona.reply.generate.v1";
const personaReplyPromptTemplateId = "prompt.persona.reply.generate.v1";
const personaReplyOutputSchemaId = "schema.persona.reply.generate.output.v1";

export type PersonaChatReplyProviderRequest = PersonaReplyGenerateInput;

export interface PersonaChatReplyProviderResponse {
  responseId: string | null;
  modelRef: string;
  finalOutput: PersonaChatFinalOutput;
  outputTextLength: number;
  redactedResponse: Record<string, unknown>;
  tokenUsage?: Record<string, unknown>;
  latencyMs: number;
}

export interface PersonaChatReplyProvider {
  generatePersonaReply(request: PersonaChatReplyProviderRequest): Promise<PersonaChatReplyProviderResponse>;
}

export class PersonaChatReplyProviderError extends Error {
  readonly retryable: boolean;

  // Creates a provider boundary error with retry classification metadata.
  constructor(message: string, retryable = true) {
    super(message);
    this.name = "PersonaChatReplyProviderError";
    this.retryable = retryable;
  }
}

export class ResponsesPersonaChatReplyProvider implements PersonaChatReplyProvider {
  private readonly config: TextProviderConfig;
  private readonly jsonSchema: JsonSchemaObject;
  private readonly localTraceConfig: LocalModelCallTraceConfig;

  // Creates a Responses API Persona Chat final reply provider.
  constructor(config: TextProviderConfig = loadTextProviderConfig(), localTraceConfig: LocalModelCallTraceConfig = loadLocalModelCallTraceConfig()) {
    const surface = getToolSurface(personaReplySurfaceId);
    const outputSchema = getProviderResponseSchema(personaReplyOutputSchemaId);
    if (surface === undefined || surface.runtime !== "provider" || surface.dbWritePermission !== "trace_only") {
      throw new PersonaChatReplyProviderError("Persona Chat reply provider surface is not registered.", false);
    }
    if (outputSchema === undefined || outputSchema.surfaceId !== personaReplySurfaceId) {
      throw new PersonaChatReplyProviderError("Persona Chat reply provider output schema is not registered.", false);
    }
    this.config = {
      ...config,
      baseUrl: normalizeResponsesBaseUrl(config.baseUrl)
    };
    this.jsonSchema = outputSchema.jsonSchema;
    this.localTraceConfig = localTraceConfig;
  }

  // Calls the configured Responses API endpoint and returns parsed final reply output.
  async generatePersonaReply(request: PersonaChatReplyProviderRequest): Promise<PersonaChatReplyProviderResponse> {
    const parsedRequest = personaReplyGenerateInputSchema.parse(request);
    const prompt = requirePersonaReplyPromptTemplate();
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? defaultProviderTimeoutMs);
    const requestBody = buildResponsesRequestBody(this.config.endpointId, parsedRequest, prompt.systemPrompt, prompt.taskPrompt, this.jsonSchema);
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
        await this.writeProviderLocalTrace({ endpointPath, httpStatus: response.status, request: parsedRequest, requestBody, responseBody: body, startedAt, status: "failed" });
        traceWritten = true;
        throw new PersonaChatReplyProviderError(`Provider request failed with HTTP ${response.status}.`, true);
      }
      if (body.status !== "completed") {
        await this.writeProviderLocalTrace({ endpointPath, httpStatus: response.status, request: parsedRequest, requestBody, responseBody: body, startedAt, status: "failed" });
        traceWritten = true;
        throw new PersonaChatReplyProviderError(`Provider response status was '${String(body.status ?? "unknown")}'.`, true);
      }

      const outputText = extractOutputText(body);
      const finalOutput = parsePersonaChatFinalOutputFromProvider(outputText);
      await this.writeProviderLocalTrace({ endpointPath, httpStatus: response.status, request: parsedRequest, requestBody, responseBody: body, startedAt, status: "succeeded" });
      traceWritten = true;

      return {
        responseId: typeof body.id === "string" ? body.id : null,
        modelRef: this.config.endpointId,
        finalOutput,
        outputTextLength: outputText.length,
        redactedResponse: {
          responseId: typeof body.id === "string" ? body.id : null,
          status: body.status,
          outputTextLength: outputText.length,
          optionalActionHint: finalOutput.optionalActionHint ?? null
        },
        ...(isRecord(body.usage) ? { tokenUsage: body.usage } : {}),
        latencyMs
      };
    } catch (error) {
      if (!traceWritten) {
        await this.writeProviderLocalTrace({ endpointPath, error, request: parsedRequest, requestBody, startedAt, status: "failed" });
      }
      if (error instanceof PersonaChatReplyProviderError) {
        throw error;
      }

      throw new PersonaChatReplyProviderError(error instanceof Error ? error.message : "Provider request failed.", true);
    } finally {
      clearTimeout(timer);
    }
  }

  // Writes a best-effort local JSONL provider call trace when local tracing is enabled.
  private async writeProviderLocalTrace(input: {
    endpointPath: string;
    error?: unknown;
    httpStatus?: number;
    request: PersonaChatReplyProviderRequest;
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
        jsonSchemaId: personaReplyOutputSchemaId,
        modelRef: this.config.endpointId,
        policyVersion: requirePersonaReplyPromptTemplate().policyVersion,
        promptTemplateId: personaReplyPromptTemplateId,
        providerResponseId:
          input.responseBody !== undefined && typeof input.responseBody.id === "string" ? input.responseBody.id : null,
        ...(typeof input.responseBody?.status === "string" ? { providerStatus: input.responseBody.status } : {}),
        providerSurfaceId: personaReplySurfaceId,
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

// Loads the registered Persona Chat reply prompt template.
function requirePersonaReplyPromptTemplate(): ReturnType<typeof getProviderPromptTemplate> & {} {
  const prompt = getProviderPromptTemplate(personaReplyPromptTemplateId);
  if (prompt === undefined || prompt.surfaceId !== personaReplySurfaceId) {
    throw new PersonaChatReplyProviderError("Persona Chat reply prompt template is not registered.", false);
  }

  return prompt;
}

// Builds the OpenAI-compatible Responses API JSON-schema request body.
function buildResponsesRequestBody(
  endpointId: string,
  request: PersonaChatReplyProviderRequest,
  systemPrompt: string,
  taskPrompt: string,
  jsonSchema: JsonSchemaObject
): Record<string, unknown> {
  return {
    model: endpointId,
    store: false,
    stream: false,
    instructions: `${systemPrompt}\n\n${taskPrompt}`,
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(request)
          }
        ]
      }
    ],
    reasoning: { effort: "minimal" },
    max_output_tokens: 1024,
    text: {
      format: {
        type: "json_schema",
        name: personaReplyOutputSchemaId.replaceAll(".", "_").replaceAll("-", "_"),
        schema: jsonSchema,
        strict: true
      }
    }
  };
}

// Normalizes docs/reference TEXT_BASE_URL values before appending /responses.
function normalizeResponsesBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/responses\/?$/u, "").replace(/\/$/u, "");
}

// Parses a provider response body into a record.
function parseResponseBody(bodyText: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(bodyText);
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new PersonaChatReplyProviderError("Provider response was not valid JSON.", true);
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

// Parses provider output text through the status-free Persona Chat final schema.
function parsePersonaChatFinalOutputFromProvider(outputText: string): PersonaChatFinalOutput {
  try {
    return personaChatFinalOutputSchema.parse(JSON.parse(outputText));
  } catch (error) {
    throw new PersonaChatReplyProviderError(
      error instanceof Error ? `Provider final reply schema invalid: ${error.message}` : "Provider final reply schema invalid.",
      false
    );
  }
}

// Narrows unknown values to records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
