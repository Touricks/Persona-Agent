// Unit tests for the Responses API Persona Chat final reply provider boundary.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  PersonaChatReplyProviderError,
  ResponsesPersonaChatReplyProvider,
  type PersonaChatReplyProviderRequest
} from "./persona-chat-reply-provider";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("Responses Persona Chat reply provider records overridden v3 rollback-arm prompt ids in the local trace", async () => {
  const traceRoot = await mkdtemp(join(tmpdir(), "persona-chat-reply-provider-override-"));
  vi.stubEnv("AI_PROMPT_OVERRIDES", "persona.reply.generate.v1=prompt.persona.reply.generate.v3");
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody({ messageText: "A history-aware reply." })));
  vi.stubGlobal("fetch", fetcher);

  try {
    const provider = new ResponsesPersonaChatReplyProvider(providerConfig(), {
      enabled: true,
      traceFilePath: join(traceRoot, ".persona", "traces", "model-calls.jsonl")
    });
    await provider.generatePersonaReply(providerRequest());
    const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;
    const traceLine = await readSingleTraceLine(traceRoot);

    expect(traceLine.promptTemplateId).toBe("prompt.persona.reply.generate.v3");
    expect(traceLine.inputSchemaId).toBe("schema.persona.reply.generate.input.v3");
    expect(traceLine.jsonSchemaId).toBe("schema.persona.reply.generate.output.v1");
    expect(String(requestBody.instructions)).toContain("bounded HistoryBlock strings");
  } finally {
    await rm(traceRoot, { force: true, recursive: true });
  }
});

test("Responses Persona Chat reply provider calls JSON-schema surface and writes local trace", async () => {
  const traceRoot = await mkdtemp(join(tmpdir(), "persona-chat-reply-provider-success-"));
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody({ messageText: "A profile-grounded reply." })));
  vi.stubGlobal("fetch", fetcher);

  try {
    const provider = new ResponsesPersonaChatReplyProvider(providerConfig(), {
      enabled: true,
      traceFilePath: join(traceRoot, ".persona", "traces", "model-calls.jsonl")
    });
    const result = await provider.generatePersonaReply(providerRequest());
    const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;
    const requestBody = JSON.parse(String(requestInit.body)) as Record<string, unknown>;
    const traceLine = await readSingleTraceLine(traceRoot);

    expect(fetcher.mock.calls[0]?.[0]).toBe("https://provider.example/api/v3/responses");
    expect((requestInit.headers as Record<string, string>).Authorization).toBe("Bearer secret-key");
    expect(requestBody).toMatchObject({
      model: "endpoint_chat",
      store: false,
      stream: false
    });
    expect(JSON.stringify(requestBody)).toContain("schema_persona_reply_generate_output_v1");
    // 094 slice 1: reasoning effort defaults to medium (091/D4) when no override is injected.
    expect(requestBody.reasoning).toEqual({ effort: "medium" });
    expect(result.finalOutput).toEqual({ messageText: "A profile-grounded reply." });
    expect(result.responseId).toBe("resp_chat_success");
    expect(traceLine.status).toBe("succeeded");
    expect(traceLine.providerSurfaceId).toBe("persona.reply.generate.v1");
    expect(traceLine.promptTemplateId).toBe("prompt.persona.reply.generate.v4");
    expect(traceLine.inputSchemaId).toBe("schema.persona.reply.generate.input.v3");
    expect(JSON.stringify(traceLine)).not.toContain("secret-key");
  } finally {
    await rm(traceRoot, { force: true, recursive: true });
  }
});

test("Responses Persona Chat reply provider splices personaIdentity into instructions and strips it from provider input", async () => {
  // ADR-017 Voice-Core: personaIdentity travels in the TRUE system position (instructions), spliced
  // between systemPrompt and taskPrompt, and is stripped from the user-side provider input JSON so
  // identity and evidence stay physically separated (P7 L1).
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody({ messageText: "Identity-grounded reply." })));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesPersonaChatReplyProvider(providerConfig(), { enabled: false, traceFilePath: "" });
  const personaIdentity = "【身份卡片】\n角色本人自述。\n\n【会话世界观】\n你正以「Alice」本人的身份，通过文字与人聊天。";

  await provider.generatePersonaReply({ ...providerRequest(), personaIdentity });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;
  const requestBody = JSON.parse(String(requestInit.body)) as {
    instructions: string;
    input: Array<{ content: Array<{ text: string }> }>;
  };
  const firstInputText = requestBody.input[0]?.content[0]?.text ?? "";

  expect(requestBody.instructions).toContain("【身份卡片】");
  expect(requestBody.instructions).toContain("【会话世界观】");
  expect(firstInputText).not.toContain("【身份卡片】");
  expect(firstInputText).not.toContain("personaIdentity");
});

test("Responses Persona Chat reply provider sends the injected reasoning effort override", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody({ messageText: "hi" })));
  vi.stubGlobal("fetch", fetcher);
  // 094 slice 1: dev-worker injects env PERSONA_CHAT_REPLY_REASONING_EFFORT through the constructor.
  const provider = new ResponsesPersonaChatReplyProvider(providerConfig(), { enabled: false, traceFilePath: "" }, "high");

  await provider.generatePersonaReply(providerRequest());
  const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;

  expect(requestBody.reasoning).toEqual({ effort: "high" });
});

test("Responses Persona Chat reply provider rejects schema-invalid final output", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody({ messageText: "hi", replyStatus: "answered" })));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesPersonaChatReplyProvider(providerConfig(), { enabled: false, traceFilePath: "" });

  await expect(provider.generatePersonaReply(providerRequest())).rejects.toBeInstanceOf(PersonaChatReplyProviderError);
  await expect(provider.generatePersonaReply(providerRequest())).rejects.toThrow();
});

test("Responses Persona Chat reply provider raises retryable boundary error on HTTP failure", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "rate_limit" } }, 429));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesPersonaChatReplyProvider(providerConfig(), { enabled: false, traceFilePath: "" });

  await expect(provider.generatePersonaReply(providerRequest())).rejects.toMatchObject({
    name: "PersonaChatReplyProviderError",
    retryable: true
  });
});

// Builds a representative provider config for test calls.
function providerConfig(): ConstructorParameters<typeof ResponsesPersonaChatReplyProvider>[0] {
  return {
    apiKey: "secret-key",
    baseUrl: "https://provider.example/api/v3/responses",
    endpointId: "endpoint_chat",
    timeoutMs: 1000
  };
}

// Builds a representative Persona Chat reply provider request.
function providerRequest(): PersonaChatReplyProviderRequest {
  return {
    lockedReplyStatus: "answered",
    profileBlocks: ["[ProfileBlock]\nrole: Alice\ncontent:\n- Uses concise planning language.\n[/ProfileBlock]"],
    historyBlocks: [],
    userMessage: "How would Alice respond?"
  };
}

// Builds a successful Responses API body with output text nested under output content.
function providerSuccessBody(output: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "resp_chat_success",
    status: "completed",
    output: [
      {
        type: "message",
        content: [
          {
            type: "output_text",
            text: JSON.stringify(output)
          }
        ]
      }
    ],
    usage: { input_tokens: 22, output_tokens: 8 }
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
