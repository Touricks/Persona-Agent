// @vitest-environment happy-dom
// Behavioral coverage for the 087-A W4 provider model-call debug section: mount-time list load, lazy
// payload load on expand, the payload_missing degraded branch, and unavailable-list handling. Only the
// fetch boundary is stubbed (vi.stubGlobal), matching trace-console-proxy.test.ts; no internal module is
// mocked, so the real client + zod parse + i18n singleton run.
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProviderModelCallsSection } from "./ProviderModelCallsSection";

const now = "2026-07-01T00:00:00.000Z";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("renders the provider model-call list and lazily loads a payload on expand", async () => {
  const fetcher = routedFetch({
    list: { modelCalls: [modelCallRef()] },
    payload: {
      ref: modelCallRef(),
      payload: {
        request: {
          instructions: "You are the persona. Stay in character.",
          input: [{ role: "user", content: "Hi" }],
          tools: [{ type: "function", name: "search_relationship_memory" }]
        },
        response: {
          output: [{ content: [{ type: "output_text", text: "Hello there." }] }],
          usage: { input_tokens: 100, output_tokens: 40 }
        },
        meta: { modelRef: "ark-1", durationMs: 12, providerStatus: "completed", providerResponseId: "resp_1", completedAt: now }
      }
    }
  });
  vi.stubGlobal("fetch", fetcher);

  render(<ProviderModelCallsSection sessionId="chat_session_1" userMessageId="chat_message_user" workspaceId="workspace_trace_test" />);

  // Section header + list row render after the mount-time list fetch resolves.
  expect(screen.getByText("Provider calls")).toBeTruthy();
  expect(screen.getByText("Debug view · includes persona and prompt body")).toBeTruthy();
  await screen.findByText("ark-1");
  expect(screen.getByText("final reply")).toBeTruthy();
  expect(screen.getByText("100 input tokens")).toBeTruthy();

  // Payload is only fetched on expand (lazy): before the click only the list call happened.
  expect(fetcher.mock.calls.some((call) => String(call[0]).endsWith("/model-calls"))).toBe(true);
  expect(fetcher.mock.calls.some((call) => String(call[0]).endsWith("/model-calls/model_call_1"))).toBe(false);

  fireEvent.click(screen.getByText("Show payload"));

  // Expanding instructions is itself collapsible; open it to reveal the verbatim body (no redaction).
  const expandInstructions = await screen.findByText("Expand");
  fireEvent.click(expandInstructions);
  await screen.findByText("You are the persona. Stay in character.");
  expect(screen.getByText("Hello there.")).toBeTruthy();
  expect(screen.getByText("search_relationship_memory")).toBeTruthy();
  expect(fetcher.mock.calls.some((call) => String(call[0]).endsWith("/model-calls/model_call_1"))).toBe(true);
});

test("shows the payload_missing notice for a dangling reference", async () => {
  const fetcher = routedFetch({
    list: { modelCalls: [modelCallRef()] },
    payload: { ref: modelCallRef(), payload: null, reason: "payload_missing" }
  });
  vi.stubGlobal("fetch", fetcher);

  render(<ProviderModelCallsSection sessionId="chat_session_1" userMessageId="chat_message_user" workspaceId="workspace_trace_test" />);
  await screen.findByText("ark-1");
  fireEvent.click(screen.getByText("Show payload"));

  await screen.findByText("Payload not stored (meta_only gate or object missing).");
});

test("re-expands a row after a failed payload load and retries the fetch", async () => {
  let payloadCalls = 0;
  const fetcher = vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes("/model-calls/")) {
      payloadCalls += 1;
      // First payload fetch fails transiently; the second (after re-expand) succeeds.
      if (payloadCalls === 1) {
        return new Response(JSON.stringify({ error: { code: "TRACE_UNAVAILABLE", message: "Payload store hiccup." } }), {
          status: 503,
          headers: { "content-type": "application/json" }
        });
      }

      return new Response(
        JSON.stringify({
          ref: modelCallRef(),
          payload: { request: { instructions: "You are the persona. Stay in character." }, meta: { modelRef: "ark-1", durationMs: 12, completedAt: now } }
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ modelCalls: [modelCallRef()] }), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetcher);

  render(<ProviderModelCallsSection sessionId="chat_session_1" userMessageId="chat_message_user" workspaceId="workspace_trace_test" />);
  await screen.findByText("ark-1");

  // First expand surfaces the transient failure in the payload pane.
  fireEvent.click(screen.getByText("Show payload"));
  await screen.findByText("Payload store hiccup.");
  expect(payloadCalls).toBe(1);

  // Collapse then re-expand: the failed cache entry must not be sticky — a second fetch fires and renders.
  fireEvent.click(screen.getByText("Hide payload"));
  fireEvent.click(screen.getByText("Show payload"));
  const expandInstructions = await screen.findByText("Expand");
  fireEvent.click(expandInstructions);
  await screen.findByText("You are the persona. Stay in character.");
  expect(payloadCalls).toBe(2);
});

test("renders an unavailable notice when the list endpoint fails", async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ error: { code: "TRACE_UNAVAILABLE", message: "Model-call index is unavailable." } }), {
      status: 503,
      headers: { "content-type": "application/json" }
    })
  );
  vi.stubGlobal("fetch", fetcher);

  render(<ProviderModelCallsSection sessionId="chat_session_1" userMessageId="chat_message_user" workspaceId="workspace_trace_test" />);

  await screen.findByText("Model-call index is unavailable.");
});

// Routes list vs payload fetches by path suffix.
function routedFetch(bodies: { list: unknown; payload: unknown }) {
  return vi.fn(async (input: unknown) => {
    const url = String(input);
    const body = url.includes("/model-calls/") ? bodies.payload : bodies.list;

    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
}

// Builds a minimal provider model-call reference fixture.
function modelCallRef() {
  return {
    id: "model_call_1",
    workspaceId: "workspace_trace_test",
    sessionId: "chat_session_1",
    userMessageId: "chat_message_user",
    callSeq: 2,
    callKind: "final_reply",
    modelRef: "ark-1",
    status: "succeeded",
    latencyMs: 12,
    tokenUsage: { input_tokens: 100, output_tokens: 40 },
    truncated: false,
    createdAt: now
  };
}
