export interface ResponsesProviderClientConfig {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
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
}

export interface ResponsesProviderClient {
  createJsonResponse(request: ResponsesJsonRequest): Promise<ResponsesJsonResult>;
}

export class ResponsesProviderError extends Error {
  readonly code = "responses_provider_error";
}

export function createResponsesProviderClient(config: ResponsesProviderClientConfig): ResponsesProviderClient {
  const fetchImpl = config.fetchImpl ?? fetch;
  const responsesUrl = `${normalizeBaseUrl(config.baseUrl)}/responses`;

  return {
    async createJsonResponse(request: ResponsesJsonRequest): Promise<ResponsesJsonResult> {
      const requestBody = createRequestBody(config.endpointId, request);
      const response = await fetchImpl(responsesUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        throw new ResponsesProviderError(`Responses API request failed with status ${response.status}.`);
      }

      const rawResponse = (await response.json()) as ResponsesApiObject;
      const outputText = extractOutputText(rawResponse);
      if (!outputText) {
        throw new ResponsesProviderError("Responses API output did not contain output_text content.");
      }

      return {
        responseId: rawResponse.id,
        requestId: response.headers.get("x-request-id") ?? rawResponse.id,
        outputText,
        rawResponse,
        requestBody,
        ...(typeof rawResponse.usage?.total_tokens === "number" ? { tokenCost: rawResponse.usage.total_tokens } : {})
      };
    }
  };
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
