// Workspace Home proxy tests for same-origin Next route forwarding.
import { afterEach, expect, test, vi } from "vitest";
import { GET } from "../../app/api/workspaces/[workspaceId]/home-summary/route";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("workspace home proxy forwards reads to the Product API summary route", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ summary: { workspace: { id: "workspace_web_test" } } }));
  vi.stubGlobal("fetch", fetcher);

  const response = await GET(new Request("http://web.test/api/workspaces/workspace_web_test/home-summary"), {
    params: Promise.resolve({ workspaceId: "workspace_web_test" })
  });
  const body = await response.json();

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://127.0.0.1:8787/api/workspaces/workspace_web_test/home-summary");
  expect(response.status).toBe(200);
  expect(body.summary.workspace.id).toBe("workspace_web_test");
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
