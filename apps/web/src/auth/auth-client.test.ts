// Auth client tests for register/login/session/logout API payloads and error mapping.
import { expect, test, vi } from "vitest";
import { loadSession, loginAccount, logoutAccount, registerAccount } from "./auth-client";

test("registers an account through POST /api/auth/register", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(sessionResponse(), 201));
  const result = await registerAccount("new-user@example.com", "correct-horse-battery", { apiBaseUrl: "http://api.test", fetcher });
  const requestInit = fetcher.mock.calls[0]?.[1] as RequestInit;

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/auth/register");
  expect(requestInit.method).toBe("POST");
  expect(JSON.parse(requestInit.body as string)).toEqual({ email: "new-user@example.com", password: "correct-horse-battery" });
  expect(result).toMatchObject({ status: "signed-in", user: { email: "new-user@example.com" } });
});

test("logs in through POST /api/auth/login", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(sessionResponse()));
  const result = await loginAccount("new-user@example.com", "correct-horse-battery", { apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/auth/login");
  expect(result).toMatchObject({ status: "signed-in", user: { email: "new-user@example.com" } });
});

test("maps invalid credentials to an error state", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      jsonResponse({ error: { code: "AUTH_INVALID_CREDENTIALS", message: "Email or password is incorrect." } }, 401)
    );
  const result = await loginAccount("new-user@example.com", "wrong-password", { apiBaseUrl: "http://api.test", fetcher });

  expect(result).toMatchObject({ status: "error", errorCode: "AUTH_INVALID_CREDENTIALS", statusCode: 401 });
});

test("treats an unauthenticated session read as signed-out rather than an error", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "AUTH_SESSION_REQUIRED" } }, 401));
  const result = await loadSession({ apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/auth/session");
  expect(result).toEqual({ status: "signed-out" });
});

test("reads a signed-in session through GET /api/auth/session", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(sessionResponse()));
  const result = await loadSession({ apiBaseUrl: "http://api.test", fetcher });

  expect(result).toMatchObject({ status: "signed-in", user: { email: "new-user@example.com" } });
});

test("logs out through POST /api/auth/logout", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ loggedOutAt: "2026-07-03T00:00:00.000Z" }));
  const result = await logoutAccount({ apiBaseUrl: "http://api.test", fetcher });

  expect(fetcher.mock.calls[0]?.[0]).toBe("http://api.test/api/auth/logout");
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
  expect(result).toEqual({ loggedOutAt: "2026-07-03T00:00:00.000Z" });
});

// Builds a session response payload matching the SessionResponse contract.
function sessionResponse(): { user: { id: string; email: string; createdAt: string; updatedAt: string } } {
  return {
    user: {
      id: "user_web_test",
      email: "new-user@example.com",
      createdAt: "2026-07-03T00:00:00.000Z",
      updatedAt: "2026-07-03T00:00:00.000Z"
    }
  };
}

// Creates a JSON fetch response for mocked auth client calls.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
