import { describe, expect, it } from "vitest";

import { createResponsesProviderClient } from "@persona-agent/ai";

describe("provider health timeout classification", () => {
  it("classifies provider timeout as retryable provider_timeout", async () => {
    const client = createResponsesProviderClient({
      baseUrl: "https://provider.example/api/v3",
      endpointId: "endpoint_test",
      apiKey: "key_test",
      fetchImpl: async () => {
        throw new DOMException("request timed out", "TimeoutError");
      }
    });

    await expect(
      client.createJsonResponse({
        schemaName: "health_check",
        jsonSchema: { type: "object", properties: {}, additionalProperties: false },
        inputText: "Return JSON."
      })
    ).rejects.toMatchObject({
      code: "provider_timeout",
      recoverability: "retry"
    });
  });
});
