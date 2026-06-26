export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmStructuredRequest {
  messages: LlmMessage[];
  responseName: string;
  templateId?: string;
  temperature?: number;
  metadata?: Record<string, string>;
}

export type ProviderValidationStatus = "unvalidated" | "valid" | "invalid";

export interface LlmProviderTrace {
  provider: string;
  model: string;
  requestId: string;
  rawText: string;
  createdAt: string;
  responseName?: string;
  templateId?: string;
  validationStatus?: ProviderValidationStatus;
}

export interface LlmProvider {
  generateStructured(request: LlmStructuredRequest): Promise<LlmProviderTrace>;
}

export interface AiPromptTemplate {
  id: string;
  purpose: string;
  responseName: string;
  temperature: number;
  messages: LlmMessage[];
  metadata: Record<string, string>;
}

export interface AiRequestBuilder<TInput> {
  templateId: string;
  build(input: TInput): LlmStructuredRequest;
}

export interface ConfiguredLlmProviderConfig {
  profile: {
    providerName: string;
    model: string;
    endpoint: string;
    healthStatus: "healthy";
  };
  apiKey: string;
}

export interface CreateConfiguredLlmProviderOptions {
  fetchImpl?: typeof fetch;
}

export class ProviderUnavailableError extends Error {
  readonly code = "provider_unavailable";

  constructor(message: string) {
    super(message);
  }
}

export function createProviderTrace(input: Omit<LlmProviderTrace, "createdAt">): LlmProviderTrace {
  return {
    ...input,
    createdAt: new Date().toISOString()
  };
}

export function createConfiguredLlmProvider(
  config: ConfiguredLlmProviderConfig,
  options: CreateConfiguredLlmProviderOptions = {}
): LlmProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = completionEndpoint(config.profile.endpoint);

  return {
    async generateStructured(request: LlmStructuredRequest): Promise<LlmProviderTrace> {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: config.profile.model,
          messages: request.messages,
          temperature: request.temperature ?? 0,
          response_format: { type: "json_object" },
          metadata: request.metadata
        })
      });

      if (!response.ok) {
        throw new ProviderUnavailableError(`Provider request failed with status ${response.status}`);
      }

      const payload = (await response.json()) as OpenAiCompatibleChatCompletion;
      const rawText = payload.choices?.[0]?.message?.content;
      if (!rawText) {
        throw new ProviderUnavailableError("Provider response did not include message content");
      }

      const requestId = response.headers.get("x-request-id") ?? payload.id ?? `provider-${Date.now()}`;
      const templateId = request.templateId ?? request.metadata?.templateId;
      const traceInput: Omit<LlmProviderTrace, "createdAt"> = {
        provider: config.profile.providerName,
        model: config.profile.model,
        requestId,
        rawText,
        responseName: request.responseName,
        validationStatus: "unvalidated"
      };
      if (templateId) {
        traceInput.templateId = templateId;
      }
      return createProviderTrace(traceInput);
    }
  };
}

function completionEndpoint(endpoint: string): string {
  const trimmed = endpoint.replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

interface OpenAiCompatibleChatCompletion {
  id?: string;
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}
