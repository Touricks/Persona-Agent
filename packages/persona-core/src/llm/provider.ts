export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmStructuredRequest {
  messages: LlmMessage[];
  responseName: string;
  temperature?: number;
  metadata?: Record<string, string>;
}

export interface LlmProviderTrace {
  provider: string;
  model: string;
  requestId: string;
  rawText: string;
  createdAt: string;
}

export interface LlmProvider {
  generateStructured(request: LlmStructuredRequest): Promise<LlmProviderTrace>;
}

export function createProviderTrace(input: Omit<LlmProviderTrace, "createdAt">): LlmProviderTrace {
  return {
    ...input,
    createdAt: new Date().toISOString()
  };
}
