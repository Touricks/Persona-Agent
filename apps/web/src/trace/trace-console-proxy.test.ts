// Trace Console Next proxy tests for Product API route forwarding.
import { afterEach, expect, test, vi } from "vitest";
import { GET as getTraceOverview } from "../../app/api/workspaces/[workspaceId]/trace/route";
import { GET as getChatSessionTrace } from "../../app/api/workspaces/[workspaceId]/trace/chat/[sessionId]/route";
import { GET as getChatMessageTrace } from "../../app/api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]/route";
import { GET as getChatModelCalls } from "../../app/api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]/model-calls/route";
import { GET as getChatModelCallPayload } from "../../app/api/workspaces/[workspaceId]/trace/chat/[sessionId]/[userMessageId]/model-calls/[modelCallId]/route";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("Trace Console overview proxy forwards query string to Fastify", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ workspaceId: "workspace_trace_test" }));
  vi.stubGlobal("fetch", fetcher);

  const response = await getTraceOverview(new Request("http://web.test/api/workspaces/workspace_trace_test/trace?limit=5"), {
    params: Promise.resolve({ workspaceId: "workspace_trace_test" })
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8787/api/workspaces/workspace_trace_test/trace?limit=5");
  expect(response.status).toBe(200);
});

test("Trace Console chat session proxy forwards to existing Fastify route", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ session: { id: "chat_session_1" } }));
  vi.stubGlobal("fetch", fetcher);

  const response = await getChatSessionTrace(new Request("http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1"), {
    params: Promise.resolve({ workspaceId: "workspace_trace_test", sessionId: "chat_session_1" })
  });

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:8787/api/workspaces/workspace_trace_test/trace/chat/chat_session_1"
  );
  expect(response.status).toBe(200);
});

test("Trace Console chat message proxy forwards to existing Fastify route", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ traces: [] }));
  vi.stubGlobal("fetch", fetcher);

  const response = await getChatMessageTrace(
    new Request("http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_1"),
    {
      params: Promise.resolve({
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_1"
      })
    }
  );

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:8787/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_1"
  );
  expect(response.status).toBe(200);
});

test("Trace Console chat model-call list proxy forwards to Fastify route", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ modelCalls: [] }));
  vi.stubGlobal("fetch", fetcher);

  const response = await getChatModelCalls(
    new Request("http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_1/model-calls"),
    {
      params: Promise.resolve({
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_1"
      })
    }
  );

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:8787/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_1/model-calls"
  );
  expect(response.status).toBe(200);
});

test("Trace Console chat model-call payload proxy forwards to Fastify route", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ ref: { id: "model_call_1" }, payload: null }));
  vi.stubGlobal("fetch", fetcher);

  const response = await getChatModelCallPayload(
    new Request("http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_1/model-calls/model_call_1"),
    {
      params: Promise.resolve({
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "chat_message_1",
        modelCallId: "model_call_1"
      })
    }
  );

  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:8787/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/chat_message_1/model-calls/model_call_1"
  );
  expect(response.status).toBe(200);
});

test("Trace Console chat proxy preserves upstream missing-message envelope", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    jsonResponse(
      {
        error: {
          code: "CHAT_MESSAGE_NOT_FOUND",
          message: "User message was not found.",
          requestId: "req-trace"
        }
      },
      404
    )
  );
  vi.stubGlobal("fetch", fetcher);

  const response = await getChatMessageTrace(
    new Request("http://web.test/api/workspaces/workspace_trace_test/trace/chat/chat_session_1/missing"),
    {
      params: Promise.resolve({
        workspaceId: "workspace_trace_test",
        sessionId: "chat_session_1",
        userMessageId: "missing"
      })
    }
  );
  const body = await response.json();

  expect(response.status).toBe(404);
  expect(body.error.code).toBe("CHAT_MESSAGE_NOT_FOUND");
});

// Creates a JSON fetch response for mocked proxy calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json"
    }
  });
}
