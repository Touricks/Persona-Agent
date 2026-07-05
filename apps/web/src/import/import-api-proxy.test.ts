// Import API proxy tests for method-specific upstream request forwarding.
import { afterEach, expect, test, vi } from "vitest";
import { proxyPersonaMemoryApiRequest } from "./import-api-proxy";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("does not forward JSON content-type for empty DELETE requests", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ deleted: true }));
  vi.stubGlobal("fetch", fetcher);

  await proxyPersonaMemoryApiRequest(
    "/api/workspaces/workspace_web_test",
    new Request("http://web.test/api/workspaces/workspace_web_test", { method: "DELETE" })
  );

  const init = fetcher.mock.calls[0]?.[1] as RequestInit;
  const headers = init.headers as Headers;

  expect(init.method).toBe("DELETE");
  expect(headers.has("content-type")).toBe(false);
});

test("forwards JSON content-type for POST requests with a body", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ workspace: { id: "workspace_web_test" } }, 201));
  vi.stubGlobal("fetch", fetcher);

  await proxyPersonaMemoryApiRequest(
    "/api/workspaces",
    new Request("http://web.test/api/workspaces", {
      body: JSON.stringify({ displayName: "Web Test Workspace" }),
      headers: {
        "content-type": "application/json"
      },
      method: "POST"
    })
  );

  const init = fetcher.mock.calls[0]?.[1] as RequestInit;
  const headers = init.headers as Headers;

  expect(init.method).toBe("POST");
  expect(headers.get("content-type")).toBe("application/json");
  expect(init.body).toBe(JSON.stringify({ displayName: "Web Test Workspace" }));
});

test("forwards the incoming cookie header to the upstream request", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ user: { id: "user_web_test" } }));
  vi.stubGlobal("fetch", fetcher);

  await proxyPersonaMemoryApiRequest(
    "/api/auth/session",
    new Request("http://web.test/api/auth/session", { headers: { cookie: "pm_session=abc123" }, method: "GET" })
  );

  const init = fetcher.mock.calls[0]?.[1] as RequestInit;
  const headers = init.headers as Headers;

  expect(headers.get("cookie")).toBe("pm_session=abc123");
});

test("passes through Set-Cookie from the upstream response to the browser", async () => {
  const upstreamResponse = new Response(JSON.stringify({ user: { id: "user_web_test" } }), {
    status: 201,
    headers: { "content-type": "application/json", "set-cookie": "pm_session=xyz789; Path=/; HttpOnly" }
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValueOnce(upstreamResponse)
  );

  const response = await proxyPersonaMemoryApiRequest(
    "/api/auth/register",
    new Request("http://web.test/api/auth/register", {
      body: JSON.stringify({ email: "web-test@example.com", password: "correct-horse-battery" }),
      headers: { "content-type": "application/json" },
      method: "POST"
    })
  );

  expect(response.headers.get("set-cookie")).toBe("pm_session=xyz789; Path=/; HttpOnly");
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
