// Fastify API foundation tests for system routes, Zod parsing, errors, and OpenAPI export.
import { expect, test } from "vitest";
import { createApiApp } from "./app";
import { redactApiErrorMessage } from "./errors";

// Creates and closes an API app around an injection assertion.
async function withApiApp(assertion: (app: Awaited<ReturnType<typeof createApiApp>>) => Promise<void>): Promise<void> {
  const app = await createApiApp();
  try {
    await assertion(app);
  } finally {
    await app.close();
  }
}

test("system health route returns typed JSON", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/health?verbose=false" });
    const body = response.json() as { status: string; service: string; verbose: boolean };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.service).toBe("persona-memory-api");
    expect(body.verbose).toBe(false);
  });
});

test("system readiness route returns foundation readiness checks", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/ready" });
    const body = response.json() as { status: string; checks: Array<{ name: string; status: string }> };

    expect(response.statusCode).toBe(200);
    expect(body.status).toBe("ready");
    expect(body.checks.map((check) => check.name)).toContain("fastify");
  });
});

test("invalid Zod-parsed query returns typed validation error envelope", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/api/system/health?verbose=yes" });
    const body = response.json() as { error: { code: string; issues: unknown[] } };

    expect(response.statusCode).toBe(400);
    expect(body.error.code).toBe("API_VALIDATION_ERROR");
    expect(body.error.issues.length).toBeGreaterThan(0);
  });
});

test("OpenAPI export contains registered system routes and no test route", async () => {
  await withApiApp(async (app) => {
    const response = await app.inject({ method: "GET", url: "/openapi.json" });
    const document = response.json() as { openapi: string; paths: Record<string, unknown> };

    expect(response.statusCode).toBe(200);
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(document.paths)).toContain("/api/system/health");
    expect(Object.keys(document.paths)).not.toContain("/test");
  });
});

test("API error redaction removes secret-bearing connection details", () => {
  const redacted = redactApiErrorMessage(
    "DATABASE_URL=postgres://user:password@localhost/db TEXT_API_KEY=secret REDIS_URL=redis://:secret@localhost:6380"
  );

  expect(redacted).not.toContain("password");
  expect(redacted).not.toContain("secret");
  expect(redacted).toContain("DATABASE_URL=[redacted]");
});
