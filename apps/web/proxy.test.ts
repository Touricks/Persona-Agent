// Root routing proxy tests for signed-in vs signed-out redirect targets.
import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterEach, expect, test } from "vitest";
import proxy from "./proxy";

const testSecret = new TextEncoder().encode("persona-memory-local-dev-only-auth-session-secret");

afterEach(() => {
  delete process.env.AUTH_SESSION_JWT_SECRET;
});

test("redirects to /landing when no session cookie is present", async () => {
  const response = await proxy(new NextRequest(new URL("http://web.test/")));

  expect(response.status).toBe(307);
  expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/landing");
});

test("redirects to /landing when the session cookie fails signature verification", async () => {
  const request = new NextRequest(new URL("http://web.test/"), {
    headers: { cookie: "pm_session=not-a-valid-jwt" }
  });

  const response = await proxy(request);

  expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/landing");
});

test("redirects to /workbench for a validly signed, unexpired session cookie", async () => {
  const token = await new SignJWT({ sid: "session_test" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user_test")
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(testSecret);
  const request = new NextRequest(new URL("http://web.test/"), {
    headers: { cookie: `pm_session=${token}` }
  });

  const response = await proxy(request);

  expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/workbench");
});

test("redirects to /landing for an expired session cookie", async () => {
  const token = await new SignJWT({ sid: "session_test" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user_test")
    .setIssuedAt()
    .setExpirationTime("-1s")
    .sign(testSecret);
  const request = new NextRequest(new URL("http://web.test/"), {
    headers: { cookie: `pm_session=${token}` }
  });

  const response = await proxy(request);

  expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/landing");
});
