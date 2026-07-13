// Adapter-level tests for the ArkResponsesChatModel thinking-config passthrough (087 D4) and the 087-A
// observability seams (onCall trace hook + static traceContext binding).
import { HumanMessage } from "@langchain/core/messages";
import { afterEach, expect, test, vi } from "vitest";
import type { ArkCallTraceEvent } from "@persona-memory/ai/client";
import { ArkResponsesChatModel, createArkResponsesChatModel } from "./langchain/model";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("default-constructed adapter sends thinking disabled on the generate request", async () => {
  const fetcher = stubProbeThenGenerate();
  const model = createArkResponsesChatModel(uniqueConfig());

  await model.invoke([new HumanMessage("hello")]);

  expect(generateRequestBody(fetcher).thinking).toEqual({ type: "disabled" });
});

test("adapter built with thinkingDisabled:false omits the thinking field on the generate request", async () => {
  const fetcher = stubProbeThenGenerate();
  const model = createArkResponsesChatModel(uniqueConfig(), { thinkingDisabled: false });

  await model.invoke([new HumanMessage("hello")]);

  // 087 D4: profile-build loop enables provider thinking, so the disable directive must be absent.
  expect(generateRequestBody(fetcher).thinking).toBeUndefined();
});

test("bindTools preserves thinkingDisabled on the returned instance", async () => {
  const fetcher = stubProbeThenGenerate();
  const model = createArkResponsesChatModel(uniqueConfig(), { thinkingDisabled: false });
  const bound = model.bindTools([]) as ArkResponsesChatModel;

  await bound.invoke([new HumanMessage("hello")]);

  // The bound instance is a fresh ArkResponsesChatModel; the thinking posture must survive rebinding.
  expect(generateRequestBody(fetcher).thinking).toBeUndefined();
});

test("087-A: the adapter forwards onCall trace events and binds the static traceContext on the generate call", async () => {
  const fetcher = stubProbeThenGenerate();
  const events: ArkCallTraceEvent[] = [];
  const traceContext = { providerSurfaceId: "persona.reply_signals.emit.v1", promptTemplateId: "prompt.x", policyVersion: "policy.x" };
  const model = createArkResponsesChatModel(uniqueConfig(), {
    onCall: async (event) => {
      events.push(event);
    },
    traceContext
  });

  await model.invoke([new HumanMessage("hello")]);

  // The probe call also emits, so select the generate event by the bound surface id.
  const generateEvent = events.find((event) => event.traceContext?.providerSurfaceId === "persona.reply_signals.emit.v1");
  expect(generateEvent).toBeDefined();
  expect(generateEvent?.traceContext).toEqual(traceContext);
  // traceContext is hook-only metadata; it must never leak into the provider request body.
  expect(generateRequestBody(fetcher).traceContext).toBeUndefined();
});

test("087-A: bindTools preserves the onCall hook and traceContext on the returned instance", async () => {
  stubProbeThenGenerate();
  const events: ArkCallTraceEvent[] = [];
  const traceContext = { providerSurfaceId: "persona.reply_signals.emit.v1" };
  const model = createArkResponsesChatModel(uniqueConfig(), {
    onCall: async (event) => {
      events.push(event);
    },
    traceContext
  });
  const bound = model.bindTools([]) as ArkResponsesChatModel;

  await bound.invoke([new HumanMessage("hello")]);

  const generateEvent = events.find((event) => event.traceContext?.providerSurfaceId === "persona.reply_signals.emit.v1");
  expect(generateEvent).toBeDefined();
});

test("S1: bindTools preserves every hook when the model is given a hook array", async () => {
  stubProbeThenGenerate();
  const first: ArkCallTraceEvent[] = [];
  const second: ArkCallTraceEvent[] = [];
  const model = createArkResponsesChatModel(uniqueConfig(), {
    onCall: [
      async (event) => {
        first.push(event);
      },
      async (event) => {
        second.push(event);
      }
    ],
    traceContext: { providerSurfaceId: "persona.reply_signals.emit.v1" }
  });

  await (model.bindTools([]) as ArkResponsesChatModel).invoke([new HumanMessage("hello")]);

  expect(first).toHaveLength(2);
  expect(second).toHaveLength(2);
  expect(first[1]?.traceContext?.providerSurfaceId).toBe("persona.reply_signals.emit.v1");
  expect(second[1]?.traceContext?.providerSurfaceId).toBe("persona.reply_signals.emit.v1");
});

// Builds a client config with a unique endpoint id so the memoized capability probe runs per test.
function uniqueConfig() {
  return {
    apiKey: "secret-key",
    baseUrl: "https://provider.example/api/v3/responses",
    endpointId: `endpoint_model_${Math.random().toString(36).slice(2)}`,
    timeoutMs: 1000
  };
}

// Stubs fetch so the first call satisfies the function-calling probe and the second returns a reply.
function stubProbeThenGenerate() {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      jsonResponse({
        id: "resp_probe",
        status: "completed",
        output: [{ type: "function_call", name: "persona_chat_capability_probe", call_id: "probe_1", arguments: "{\"ok\":\"ready\"}" }]
      })
    )
    .mockResolvedValueOnce(
      jsonResponse({
        id: "resp_gen",
        status: "completed",
        output: [{ type: "message", content: [{ type: "output_text", text: "hi" }] }]
      })
    );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

// Reads the second fetch body (the generate call; the first is the capability probe).
function generateRequestBody(fetcher: ReturnType<typeof vi.fn>): Record<string, unknown> {
  return JSON.parse(String((fetcher.mock.calls[1]?.[1] as RequestInit).body)) as Record<string, unknown>;
}

// Creates a Response object for stubbed fetch calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
