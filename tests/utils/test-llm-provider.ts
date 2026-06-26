import { createProviderTrace, type LlmProvider, type LlmStructuredRequest } from "@persona-agent/ai";

export function createTestLlmProvider(options: { summary?: string; rawText?: string } = {}): LlmProvider {
  return {
    async generateStructured(request: LlmStructuredRequest) {
      return createProviderTrace({
        provider: "test",
        model: "test-model",
        requestId: "test-request-1",
        responseName: request.responseName,
        templateId: request.metadata?.templateId,
        validationStatus: "unvalidated",
        rawText: options.rawText ?? JSON.stringify({ summary: options.summary ?? "LLM test answer." })
      });
    }
  };
}
