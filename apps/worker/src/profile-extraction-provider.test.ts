// Unit tests for the Responses API profile extraction provider boundary.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  ProfileExtractionProviderError,
  ResponsesProfileExtractionProvider,
  type ProfileExtractionProviderRequest
} from "./profile-extraction-provider";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("Responses provider writes local JSONL trace for successful model calls", async () => {
  const traceRoot = await mkdtemp(join(tmpdir(), "persona-provider-trace-success-"));
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody()));
  vi.stubGlobal("fetch", fetcher);

  try {
    const provider = new ResponsesProfileExtractionProvider(providerConfig(), {
      enabled: true,
      traceFilePath: join(traceRoot, ".persona", "traces", "model-calls.jsonl")
    });
    const result = await provider.generateProfileExtraction(providerRequest());
    const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;
    const requestBody = JSON.parse(String(requestInit.body)) as Record<string, unknown>;
    const traceLine = await readSingleTraceLine(traceRoot);

    expect(fetcher.mock.calls[0]?.[0]).toBe("https://provider.example/api/v3/responses");
    expect((requestInit.headers as Record<string, string>).Authorization).toBe("Bearer secret-key");
    // The per-section budgets drive reasoning effort through the request instead of a hardcoded value.
    expect(requestBody.reasoning).toEqual({ effort: "low" });
    expect(result.responseId).toBe("resp_success");
    expect(result.parsedJson).toEqual({ signals: [], warnings: ["none"] });
    expect(traceLine.status).toBe("succeeded");
    expect(traceLine.providerResponseId).toBe("resp_success");
    expect(traceLine.providerSurfaceId).toBe("profile.extract.section_signals.emit.v1");
    expect(JSON.stringify(traceLine)).toContain("system prompt");
    expect(JSON.stringify(traceLine)).toContain("source text for local trace");
    expect(JSON.stringify(traceLine)).toContain("warnings");
    expect(JSON.stringify(traceLine)).not.toContain("secret-key");
  } finally {
    await rm(traceRoot, { force: true, recursive: true });
  }
});

test("Responses provider writes local JSONL trace for HTTP failures", async () => {
  const traceRoot = await mkdtemp(join(tmpdir(), "persona-provider-trace-failure-"));
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "bad_request" } }, 500));
  vi.stubGlobal("fetch", fetcher);

  try {
    const provider = new ResponsesProfileExtractionProvider(providerConfig(), {
      enabled: true,
      traceFilePath: join(traceRoot, ".persona", "traces", "model-calls.jsonl")
    });

    await expect(provider.generateProfileExtraction(providerRequest())).rejects.toBeInstanceOf(ProfileExtractionProviderError);
    const traceLine = await readSingleTraceLine(traceRoot);

    expect(traceLine.status).toBe("failed");
    expect(traceLine.httpStatus).toBe(500);
    expect(traceLine.response).toEqual({ error: { code: "bad_request" } });
    expect(JSON.stringify(traceLine)).not.toContain("secret-key");
  } finally {
    await rm(traceRoot, { force: true, recursive: true });
  }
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
      messages: [{ text: "source text for local trace" }]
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

// Reads the first local provider trace JSON line from a temp workspace root.
async function readSingleTraceLine(traceRoot: string): Promise<Record<string, unknown>> {
  const content = await readFile(join(traceRoot, ".persona", "traces", "model-calls.jsonl"), "utf8");

  return JSON.parse(content.trim()) as Record<string, unknown>;
}
