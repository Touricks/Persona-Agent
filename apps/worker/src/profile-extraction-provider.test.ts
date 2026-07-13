// Unit tests for the Responses API profile extraction provider boundary.
import { afterEach, expect, test, vi } from "vitest";
import {
  ProfileExtractionProviderError,
  ResponsesProfileExtractionProvider,
  type ProfileExtractionProviderRequest
} from "./profile-extraction-provider";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("Responses provider sends the configured structured request and returns parsed output", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody()));
  vi.stubGlobal("fetch", fetcher);

  const provider = new ResponsesProfileExtractionProvider(providerConfig());
  const result = await provider.generateProfileExtraction(providerRequest());
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;
  const requestBody = JSON.parse(String(requestInit.body)) as Record<string, unknown>;

  expect(fetcher.mock.calls[0]?.[0]).toBe("https://provider.example/api/v3/responses");
  expect((requestInit.headers as Record<string, string>).Authorization).toBe("Bearer secret-key");
  // The per-section budgets drive reasoning effort through the request instead of a hardcoded value.
  expect(requestBody.reasoning).toEqual({ effort: "low" });
  expect(result.responseId).toBe("resp_success");
  expect(result.parsedJson).toEqual({ signals: [], warnings: ["none"] });
});

test("Responses provider returns a redacted boundary error for HTTP failures", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "bad_request" } }, 500));
  vi.stubGlobal("fetch", fetcher);

  const provider = new ResponsesProfileExtractionProvider(providerConfig());
  const failure = await provider.generateProfileExtraction(providerRequest()).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(ProfileExtractionProviderError);
  expect((failure as Error).message).not.toContain("secret-key");
});

// Builds a representative provider config for test calls.
function providerConfig(): ConstructorParameters<typeof ResponsesProfileExtractionProvider>[0] {
  return {
    apiKey: "secret-key",
    baseUrl: "https://provider.example/api/v3/responses",
    endpointId: "endpoint_profile",
    timeoutMs: 1000
  };
}

// Builds a representative profile extraction provider request.
function providerRequest(): ProfileExtractionProviderRequest {
  return {
    systemPrompt: "system prompt",
    taskPrompt: "task prompt",
    jsonSchemaId: "schema.profile.extract.section_signals.emit.input.v1",
    jsonSchema: {
      type: "object",
      properties: {
        signals: { type: "array", items: { type: "object" } },
        warnings: { type: "array", items: { type: "string" } }
      },
      required: ["signals"],
      additionalProperties: false
    },
    policyVersion: "persona-memory-v10-p0",
    promptTemplateId: "prompt.profile.extract.section.v1",
    providerInput: {
      messages: [{ text: "source text for provider input" }]
    },
    providerSurfaceId: "profile.extract.section_signals.emit.v1",
    reasoningEffort: "low"
  };
}

// Builds a successful Responses API body with output text nested under output content.
function providerSuccessBody(): Record<string, unknown> {
  return {
    id: "resp_success",
    status: "completed",
    output: [
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: JSON.stringify({ signals: [], warnings: ["none"] })
          }
        ]
      }
    ],
    usage: { input_tokens: 12, output_tokens: 8 }
  };
}

// Creates a Response object for provider fetch tests.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}
