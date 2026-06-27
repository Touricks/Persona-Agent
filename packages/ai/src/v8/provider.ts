export interface ResponsesProviderClientConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface ResponsesJsonRequest {
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  inputText: string;
  instructions?: string;
  temperature?: number;
}

export interface ResponsesJsonResult {
  responseId: string;
  requestId: string;
  outputText: string;
  rawResponse: unknown;
  requestBody: Record<string, unknown>;
  tokenCost?: number;
  latencyMs?: number;
}

export interface ResponsesProviderClient {
  createJsonResponse(request: ResponsesJsonRequest): Promise<ResponsesJsonResult>;
}

export class ResponsesProviderError extends Error {
  readonly code: string;
  readonly recoverability: "none" | "retry";
  readonly httpStatus?: number;

  constructor(input: { code: string; message: string; recoverability: "none" | "retry"; httpStatus?: number }) {
    super(input.message);
    this.name = "ResponsesProviderError";
    this.code = input.code;
    this.recoverability = input.recoverability;
    if (typeof input.httpStatus === "number") {
      this.httpStatus = input.httpStatus;
    }
  }
}

export function createResponsesProviderClient(config: ResponsesProviderClientConfig): ResponsesProviderClient {
  const fetchImpl = config.fetchImpl ?? fetch;
  const responsesUrl = `${normalizeBaseUrl(config.baseUrl)}/responses`;

  return {
    async createJsonResponse(request: ResponsesJsonRequest): Promise<ResponsesJsonResult> {
      const requestBody = createRequestBody(config.endpointId, request);
      const startedAt = Date.now();
      let response: Response;
      try {
        response = await fetchImpl(responsesUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(config.timeoutMs ?? 30_000)
        });
      } catch (error) {
        throw classifyProviderTransportError(error);
      }

      if (!response.ok) {
        throw new ResponsesProviderError({
          code: response.status === 401 || response.status === 403 ? "provider_unauthorized" : "provider_unavailable",
          message: `Responses API request failed with status ${response.status}.`,
          recoverability: response.status >= 500 || response.status === 429 ? "retry" : "none",
          httpStatus: response.status
        });
      }

      const rawResponse = (await response.json()) as ResponsesApiObject;
      const outputText = extractOutputText(rawResponse);
      if (!outputText) {
        throw new ResponsesProviderError({
          code: "provider_contract_invalid",
          message: "Responses API output did not contain output_text content.",
          recoverability: "none"
        });
      }

      return {
        responseId: rawResponse.id,
        requestId: response.headers.get("x-request-id") ?? rawResponse.id,
        outputText,
        rawResponse,
        requestBody,
        ...(typeof rawResponse.usage?.total_tokens === "number" ? { tokenCost: rawResponse.usage.total_tokens } : {}),
        latencyMs: Date.now() - startedAt
      };
    }
  };
}

function classifyProviderTransportError(error: unknown): ResponsesProviderError {
  if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return new ResponsesProviderError({
      code: "provider_timeout",
      message: error.message || "Responses API request timed out.",
      recoverability: "retry"
    });
  }
  if (error instanceof Error) {
    return new ResponsesProviderError({
      code: "provider_unavailable",
      message: error.message,
      recoverability: "retry"
    });
  }
  return new ResponsesProviderError({
    code: "provider_unavailable",
    message: String(error),
    recoverability: "retry"
  });
}

function createRequestBody(endpointId: string, request: ResponsesJsonRequest): Record<string, unknown> {
  return {
    model: endpointId,
    store: true,
    stream: false,
    ...(request.instructions ? { instructions: request.instructions } : {}),
    input: [
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: request.inputText
          }
        ]
      }
    ],
    ...(typeof request.temperature === "number" ? { temperature: request.temperature } : {}),
    text: {
      format: {
        type: "json_schema",
        name: request.schemaName,
        schema: request.jsonSchema,
        strict: true
      }
    }
  };
}

function extractOutputText(response: ResponsesApiObject): string {
  if (typeof response.output_text === "string" && response.output_text.length > 0) {
    return response.output_text;
  }

  return (
    response.output
      ?.flatMap((item) => item.content ?? [])
      .filter((content) => content.type === "output_text" && typeof content.text === "string")
      .map((content) => content.text)
      .join("\n") ?? ""
  );
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "").replace(/\/responses$/, "");
}

interface ResponsesApiObject {
  id: string;
  output_text?: string | null;
  output?: Array<{
    type: string;
    content?: Array<{
      type?: string;
      text?: string;
    }>;
  }>;
  usage?: {
    total_tokens?: number;
  };
}
