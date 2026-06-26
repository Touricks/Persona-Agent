import type { AiPromptTemplate, LlmStructuredRequest } from "../provider/provider.js";

export function buildRequest(template: AiPromptTemplate, userPayload: unknown): LlmStructuredRequest {
  return {
    messages: [
      ...template.messages,
      {
        role: "user",
        content: JSON.stringify(userPayload, null, 2)
      }
    ],
    responseName: template.responseName,
    templateId: template.id,
    temperature: template.temperature,
    metadata: {
      ...template.metadata,
      templateId: template.id
    }
  };
}
