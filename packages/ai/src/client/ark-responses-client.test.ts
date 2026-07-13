// Unit tests for the shared Ark Responses transport client behaviors.
import { afterEach, expect, test, vi } from "vitest";
import { ArkResponsesClient, type ArkFunctionToolSchema } from "./ark-responses-client";
import { ArkResponsesClientError } from "./errors";
import { createArkPromptTraceIdentity, type ArkCallTraceEvent } from "./trace";
import { resolveActivePrompt } from "../active-versions";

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

test.each([
  {
    name: "success",
    expectedStatus: "succeeded" as const,
    fetch: () => Promise.resolve(jsonResponse(successBody(JSON.stringify({ ok: true })))),
    assert: async (client: ArkResponsesClient) => expect(client.generateStructuredJson(structuredRequest())).resolves.toMatchObject({ responseId: "resp_1" })
  },
  {
    name: "HTTP error",
    expectedStatus: "failed" as const,
    fetch: () => Promise.resolve(jsonResponse({ error: { code: "bad_gateway" } }, 502)),
    assert: async (client: ArkResponsesClient) => expect(client.generateStructuredJson(structuredRequest())).rejects.toMatchObject({ httpStatus: 502 })
  },
  {
    name: "parse error",
    expectedStatus: "failed" as const,
    fetch: () => Promise.resolve(new Response("<html>not json</html>", { status: 200 })),
    assert: async (client: ArkResponsesClient) => expect(client.generateStructuredJson(structuredRequest())).rejects.toThrow("not valid JSON")
  },
  {
    name: "transport error",
    expectedStatus: "failed" as const,
    fetch: () => Promise.reject(new Error("network down; Authorization=Bearer secret-key")),
    assert: async (client: ArkResponsesClient) => expect(client.generateStructuredJson(structuredRequest())).rejects.toThrow("network down")
  }
])("records deterministic dispatch and terminal timestamps for $name", async ({ fetch, assert, expectedStatus }) => {
  const events: ArkCallTraceEvent[] = [];
  const clock = deterministicClock("2026-07-12T10:00:00.000Z", "2026-07-12T10:00:00.125Z");
  vi.stubGlobal("fetch", vi.fn(fetch));
  const client = new ArkResponsesClient(clientConfig(), {
    now: clock,
    onCall: async (event) => {
      events.push(event);
    }
  });

  await assert(client);

  expect(clock).toHaveBeenCalledTimes(2);
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    startedAt: "2026-07-12T10:00:00.000Z",
    completedAt: "2026-07-12T10:00:00.125Z",
    durationMs: 125,
    status: expectedStatus
  });
  expect(new Date(events[0]!.completedAt).getTime() - new Date(events[0]!.startedAt).getTime()).toBe(events[0]!.durationMs);
  if (events[0]?.status === "failed") {
    expect(events[0]?.error?.message).not.toContain("secret-key");
  }
});

test("records timeout/abort as one terminal failure with the same timestamp invariant", async () => {
  const events: ArkCallTraceEvent[] = [];
  const clock = deterministicClock("2026-07-12T10:01:00.000Z", "2026-07-12T10:01:00.250Z");
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("request timed out", "AbortError")));
      })
    )
  );
  try {
    const client = new ArkResponsesClient({ ...clientConfig(), timeoutMs: 1 }, {
      now: clock,
      onCall: async (event) => {
        events.push(event);
      }
    });

    const pending = client.generateStructuredJson(structuredRequest());
    const rejection = expect(pending).rejects.toThrow("request timed out");
    await vi.advanceTimersByTimeAsync(1);
    await rejection;

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      status: "failed",
      startedAt: "2026-07-12T10:01:00.000Z",
      completedAt: "2026-07-12T10:01:00.250Z",
      durationMs: 250
    });
    expect(new Date(events[0]!.completedAt).getTime() - new Date(events[0]!.startedAt).getTime()).toBe(events[0]!.durationMs);
  } finally {
    vi.useRealTimers();
  }
});

test("marks capability probes as explicit system/no-workspace exclusions", async () => {
  const events: ArkCallTraceEvent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        id: "resp_probe",
        status: "completed",
        output: [{ type: "function_call", name: "persona_chat_capability_probe", call_id: "probe_1", arguments: "{}" }]
      })
    )
  );
  const client = new ArkResponsesClient({ ...clientConfig(), endpointId: `endpoint_probe_scope_${Math.random().toString(36).slice(2)}` }, {
    onCall: async (event) => {
      events.push(event);
    }
  });

  await client.ensureFunctionCallingAvailable();

  expect(events).toHaveLength(1);
  expect(events[0]?.traceContext).toMatchObject({ captureScope: "system", probe: "persona_chat_capability_probe" });
});

test("prompt trace identity records the canonical-v1 effective hash without coupling independent behaviour identities", () => {
  const prompt = resolveActivePrompt("persona.reply.generate.v1", {});
  const common = {
    providerSurfaceId: "persona.reply.generate.v1",
    promptContractId: "persona.reply.generate.contract.status_locked.v1",
    supplyLayoutId: "persona.reply.generate.supply.persona_identity_between_system_task.v1",
    responseSchemaId: "schema.persona.reply.generate.output.v1"
  };

  const identity = createArkPromptTraceIdentity({ prompt, ...common });

  expect(identity).toMatchObject({
    promptTemplateId: "prompt.persona.reply.generate.v1",
    promptVersion: "persona-reply-generate-v1",
    experimentArm: "baseline",
    promptContractId: common.promptContractId,
    supplyLayoutId: common.supplyLayoutId,
    responseSchemaId: common.responseSchemaId
  });
  expect(identity.contentHash).toBe("sha256:456324ff69cb2753c6cd9def8dd4834872fcf476ba641d94fdf060ba891d3f44");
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

test("transport error hook events redact connection strings, secret assignments, headers, and data URLs", async () => {
  const events: ArkCallTraceEvent[] = [];
  const secrets = {
    postgres: "postgresql://db_user:db_pass@db.internal:5432/persona",
    redis: "redis://:redis_pass@cache.internal:6379/0",
    apiKey: "trace-text-api-key",
    bearer: "trace-bearer-token",
    cookie: "pm_session=trace-cookie",
    credentialUrl: "https://alice:trace-password@example.internal/private",
    dataUrl: "data:text/plain;base64,dHJhY2Utc2VjcmV0"
  };
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(
      new Error(
        `connect failed DATABASE_URL=${secrets.postgres} REDIS_URL=${secrets.redis} driver_error ${secrets.postgres} TEXT_API_KEY=${secrets.apiKey} Authorization: Bearer ${secrets.bearer} Cookie: ${secrets.cookie} upstream=${secrets.credentialUrl} payload=${secrets.dataUrl}`
      )
    )
  );
  const client = new ArkResponsesClient(clientConfig(), {
    onCall: async (event) => {
      events.push(event);
    }
  });

  await expect(client.generateStructuredJson(structuredRequest())).rejects.toThrow("connect failed");

  const eventText = JSON.stringify(events[0]);
  expect(events).toHaveLength(1);
  for (const secret of Object.values(secrets)) {
    expect(eventText).not.toContain(secret);
  }
  expect(eventText).toContain("[REDACTED]");
  expect(eventText).toContain("[REDACTED_CONNECTION_URL]");
  expect(eventText).toContain("[REDACTED_CREDENTIAL_URL]");
  expect(eventText).toContain("[REDACTED_DATA_URL]");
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

// Returns one deterministic clock value per dispatch and terminal capture, then repeats the terminal
// value if a test unexpectedly reads it again so failures remain inspectable.
function deterministicClock(startedAt: string, completedAt: string) {
  const values = [new Date(startedAt), new Date(completedAt)];
  let index = 0;
  return vi.fn(() => values[Math.min(index++, values.length - 1)]!);
}
