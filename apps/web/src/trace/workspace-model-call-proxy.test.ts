// Canonical model-call same-origin proxy forwarding tests.
import { afterEach, expect, test, vi } from "vitest";

import { GET as getDetail } from "../../app/api/workspaces/[workspaceId]/trace/model-calls/[modelCallId]/route";
import { GET as getList } from "../../app/api/workspaces/[workspaceId]/trace/model-calls/route";

afterEach(() => vi.unstubAllGlobals());

test("list proxy preserves the canonical filter and cursor query", async () => {
  const fetcher = vi.fn().mockResolvedValue(jsonResponse({ modelCalls: [], availability: { state: "current" } }));
  vi.stubGlobal("fetch", fetcher);
  const request = new Request("http://web.test/api/workspaces/workspace%20one/trace/model-calls?status=failed&modelRef=ark&cursor=opaque");
  const response = await getList(request, { params: Promise.resolve({ workspaceId: "workspace one" }) });

  expect(response.status).toBe(200);
  expect(fetcher.mock.calls[0]?.[0]).toBe(
    "http://127.0.0.1:8787/api/workspaces/workspace%20one/trace/model-calls?status=failed&modelRef=ark&cursor=opaque"
  );
});

test("detail proxy forwards only the canonical encoded model-call path", async () => {
  const fetcher = vi.fn().mockResolvedValue(jsonResponse({ error: { code: "WORKSPACE_MODEL_CALL_NOT_FOUND" } }, 404));
  vi.stubGlobal("fetch", fetcher);
  const request = new Request("http://web.test/api/workspaces/workspace%20one/trace/model-calls/call%20one");
  const response = await getDetail(request, { params: Promise.resolve({ workspaceId: "workspace one", modelCallId: "call one" }) });

  expect(response.status).toBe(404);
  expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8787/api/workspaces/workspace%20one/trace/model-calls/call%20one");
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
