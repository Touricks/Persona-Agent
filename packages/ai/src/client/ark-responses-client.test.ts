// Unit tests for the shared Ark Responses transport client behaviors.
import { afterEach, expect, test, vi } from "vitest";
import { ArkResponsesClient, type ArkFunctionToolSchema } from "./ark-responses-client";
import { ArkResponsesClientError } from "./errors";
import type { ArkCallTraceEvent } from "./trace";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("generateStructuredJson returns parsed output from nested output arrays", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(successBody(JSON.stringify({ ok: true }))));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  const result = await client.generateStructuredJson(structuredRequest());
  const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;

  expect(fetcher.mock.calls[0]?.[0]).toBe("https://provider.example/api/v3/responses");
  expect(result.responseId).toBe("resp_1");
  expect(result.parsedJson).toEqual({ ok: true });
  expect(result.tokenUsage).toEqual({ input_tokens: 2, output_tokens: 1 });
  expect(JSON.stringify(requestBody)).toContain("schema_example_output_v1");
  expect(requestBody).toMatchObject({ model: "endpoint_test", store: false, stream: false });
});

test("generateStructuredJson preserves invalid provider JSON for schema rejection", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(successBody("not json at all")));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  const result = await client.generateStructuredJson(structuredRequest());

  expect(result.parsedJson).toEqual({ invalidProviderJson: "not json at all" });
});

test("HTTP failures raise redacted errors without leaking the api key", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "rate_limit", message: "slow down" } }, 429));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  const failure = await client.generateStructuredJson(structuredRequest()).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(ArkResponsesClientError);
  expect((failure as ArkResponsesClientError).httpStatus).toBe(429);
  expect((failure as ArkResponsesClientError).retryable).toBe(true);
  expect((failure as Error).message).toContain("HTTP 429");
  expect((failure as Error).message).toContain("rate_limit");
  expect((failure as Error).message).not.toContain("secret-key");
});

test("non-completed provider status raises a transport error", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ id: "resp_x", status: "incomplete" }));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  await expect(client.generateStructuredJson(structuredRequest())).rejects.toThrow("Provider response status was 'incomplete'.");
});

test("invalid JSON response bodies raise a transport error", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 200 }));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  await expect(client.generateStructuredJson(structuredRequest())).rejects.toThrow("Provider response was not valid JSON.");
});

test("generateWithTools extracts function calls with string and object arguments", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse({
      id: "resp_tools",
      status: "completed",
      output: [
        { type: "function_call", name: "tool_a", call_id: "call_1", arguments: JSON.stringify({ key: "v" }) },
        { type: "function_call", name: "tool_b", arguments: { direct: true } }
      ]
    })
  );
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  const result = await client.generateWithTools({ inputItems: [userItem()], tools: [probeTool()], toolChoice: "auto" });
  const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;

  expect(result.functionCalls).toEqual([
    { name: "tool_a", args: { key: "v" }, callId: "call_1" },
    { name: "tool_b", args: { direct: true }, callId: "tool_call_1" }
  ]);
  expect(requestBody).toMatchObject({ thinking: { type: "disabled" }, tool_choice: "auto" });
});

test("generateWithTools omits the thinking field when thinkingDisabled is false", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ id: "resp_tools", status: "completed", output: [] }));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig());

  await client.generateWithTools({ inputItems: [userItem()], tools: [probeTool()], toolChoice: "auto", thinkingDisabled: false });
  const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;

  // 087 D4: thinkingDisabled:false enables provider thinking, so the request must NOT carry the
  // disable directive (the default-disabled path is covered by the test above).
  expect(requestBody.thinking).toBeUndefined();
  expect(requestBody).toMatchObject({ tool_choice: "auto" });
});

test("ensureFunctionCallingAvailable memoizes one probe per endpoint across instances", async () => {
  const fetcher = vi.fn().mockResolvedValue(
    jsonResponse({
      id: "resp_probe",
      status: "completed",
      output: [{ type: "function_call", name: "persona_chat_capability_probe", call_id: "probe_1", arguments: "{\"ok\":\"ready\"}" }]
    })
  );
  vi.stubGlobal("fetch", fetcher);
  const config = { ...clientConfig(), endpointId: `endpoint_probe_${Math.random().toString(36).slice(2)}` };

  await new ArkResponsesClient(config).ensureFunctionCallingAvailable();
  await new ArkResponsesClient(config).ensureFunctionCallingAvailable();

  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("probe failure raises and clears the memo so a retry can probe again", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse({ id: "resp_probe", status: "completed", output: [] }))
    .mockResolvedValueOnce(
      jsonResponse({
        id: "resp_probe2",
        status: "completed",
        output: [{ type: "function_call", name: "persona_chat_capability_probe", call_id: "probe_2", arguments: "{}" }]
      })
    );
  vi.stubGlobal("fetch", fetcher);
  const config = { ...clientConfig(), endpointId: `endpoint_probe_${Math.random().toString(36).slice(2)}` };

  await expect(new ArkResponsesClient(config).ensureFunctionCallingAvailable()).rejects.toThrow("did not return a function_call");
  await new ArkResponsesClient(config).ensureFunctionCallingAvailable();

  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("onCall hook fires with redacted events on success and failure", async () => {
  const events: ArkCallTraceEvent[] = [];
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(jsonResponse(successBody(JSON.stringify({ ok: true }))))
    .mockResolvedValueOnce(jsonResponse({ error: { code: "boom" } }, 500));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig(), {
    onCall: async (event) => {
      events.push(event);
    }
  });

  await client.generateStructuredJson({ ...structuredRequest(), traceContext: { jsonSchemaId: "schema.example.output.v1" } });
  await client.generateStructuredJson(structuredRequest()).catch(() => undefined);

  expect(events).toHaveLength(2);
  expect(events[0]).toMatchObject({ status: "succeeded", providerResponseId: "resp_1", traceContext: { jsonSchemaId: "schema.example.output.v1" } });
  expect(events[1]).toMatchObject({ status: "failed", httpStatus: 500 });
  expect(JSON.stringify(events)).not.toContain("secret-key");
});

test("onCall accepts an array of hooks and fans out to each, isolating a throwing hook (094)", async () => {
  const first: ArkCallTraceEvent[] = [];
  const third: ArkCallTraceEvent[] = [];
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(successBody(JSON.stringify({ ok: true }))));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig(), {
    onCall: [
      async (event) => {
        first.push(event);
      },
      async () => {
        throw new Error("observer failed");
      },
      async (event) => {
        third.push(event);
      }
    ]
  });

  // A throwing middle hook must not block the third hook nor surface to the caller.
  await expect(client.generateStructuredJson(structuredRequest())).resolves.toMatchObject({ responseId: "resp_1" });

  expect(first).toHaveLength(1);
  expect(third).toHaveLength(1);
  expect(third[0]).toMatchObject({ status: "succeeded", providerResponseId: "resp_1" });
});

test("an empty onCall array leaves the client hook-free (094)", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(successBody(JSON.stringify({ ok: true }))));
  vi.stubGlobal("fetch", fetcher);
  const client = new ArkResponsesClient(clientConfig(), { onCall: [] });

  await expect(client.generateStructuredJson(structuredRequest())).resolves.toMatchObject({ responseId: "resp_1" });
});

// Builds a representative client config for transport tests.
function clientConfig() {
  return {
    apiKey: "secret-key",
    baseUrl: "https://provider.example/api/v3/responses",
    endpointId: "endpoint_test",
    timeoutMs: 1000
  };
}

// Builds a representative structured JSON request.
function structuredRequest() {
  return {
    instructions: "system\n\ntask",
    providerInput: { question: "hello" },
    schemaName: "schema.example.output.v1",
    jsonSchema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false },
    maxOutputTokens: 256
  };
}

// Builds a completed Responses body with nested output text.
function successBody(outputText: string): Record<string, unknown> {
  return {
    id: "resp_1",
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: outputText }] }],
    usage: { input_tokens: 2, output_tokens: 1 }
  };
}

// Builds a minimal user input item for tool-call requests.
function userItem(): Record<string, unknown> {
  return { role: "user", content: [{ type: "input_text", text: "call the tool" }] };
}

// Builds a minimal strict function tool schema for tool-call requests.
function probeTool(): ArkFunctionToolSchema {
  return {
    type: "function",
    name: "tool_a",
    description: "Test tool.",
    parameters: { type: "object", properties: { key: { type: "string" } }, required: ["key"], additionalProperties: false },
    strict: true
  };
}

// Creates a Response object for stubbed fetch calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
