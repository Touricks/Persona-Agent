// Unit tests for the shared worker-side secret redaction. Token-shaped keys fail closed; only known
// finite numeric counters below explicit usage containers and numeric max-output parameter fields stay
// observable, while singular/plural credentials and header/api-key/secret fields are redacted.
import { describe, expect, it } from "vitest";
import { createModelCallRedactor, isSecretKey, redactSecrets } from "./redact-secrets";

describe("redactSecrets", () => {
  it("keeps ark response.usage token counts readable (095 payload view)", () => {
    const payload = {
      usage: {
        input_tokens: 1234,
        output_tokens: 567,
        total_tokens: 1801,
        input_tokens_details: { cached_tokens: 200, reasoning_tokens: 0 },
        output_tokens_details: { reasoning_tokens: 42 }
      }
    };

    // Object identity of values is not preserved (redactSecrets rebuilds), but the numbers must survive.
    expect(redactSecrets(payload)).toEqual(payload);
  });

  it("still redacts singular credential tokens, api keys, headers, and secrets", () => {
    const redacted = redactSecrets({
      Authorization: "Bearer sk-live-123",
      TEXT_API_KEY: "key_abc",
      apiKey: "key_def",
      access_token: "at_1",
      accessToken: "at_camel_1",
      refresh_token: "rt_1",
      session_token: "st_1",
      token: "t_1",
      bearer: "b_1",
      client_secret: "cs_1",
      password: "hunter2"
    }) as Record<string, unknown>;

    expect(redacted.Authorization).toBe("[REDACTED]");
    expect(redacted.TEXT_API_KEY).toBe("[REDACTED]");
    expect(redacted.apiKey).toBe("[REDACTED]");
    expect(redacted.access_token).toBe("[REDACTED]");
    expect(redacted.accessToken).toBe("[REDACTED]");
    expect(redacted.refresh_token).toBe("[REDACTED]");
    expect(redacted.session_token).toBe("[REDACTED]");
    expect(redacted.token).toBe("[REDACTED]");
    expect(redacted.bearer).toBe("[REDACTED]");
    expect(redacted.client_secret).toBe("[REDACTED]");
    expect(redacted.password).toBe("[REDACTED]");
  });

  it("redacts credentials but preserves usage counts sitting side by side in one payload", () => {
    const redacted = redactSecrets({
      Authorization: "Bearer sk-secret",
      usage: { input_tokens: 5, output_tokens: 7, total_tokens: 12 }
    }) as Record<string, unknown>;

    expect(redacted.Authorization).toBe("[REDACTED]");
    expect(redacted.usage).toEqual({ input_tokens: 5, output_tokens: 7, total_tokens: 12 });
  });

  it("redacts embedded connection strings and env/header dumps without touching token usage", () => {
    const message = "DATABASE_URL=postgresql://db_user:db_pass@db.internal:5432/persona REDIS_URL=redis://:redis_pass@cache.internal:6379/0 driver_error postgresql://db_user:db_pass@db.internal:5432/persona TEXT_API_KEY=trace-key Authorization: Bearer trace-bearer Cookie: pm_session=trace-cookie access_tokens=oauth-access refreshTokens=oauth-refresh session_tokens=oauth-session upstream=https://alice:trace-password@example.internal/private payload=data:text/plain;base64,dHJhY2Utc2VjcmV0";
    const redacted = redactSecrets({ error: { message }, usage: { input_tokens: 5, output_tokens: 7 } }) as {
      error: { message: string };
      usage: Record<string, number>;
    };

    for (const secret of ["db_pass", "redis_pass", "trace-key", "trace-bearer", "trace-cookie", "oauth-access", "oauth-refresh", "oauth-session", "trace-password", "dHJhY2Utc2VjcmV0"]) {
      expect(redacted.error.message).not.toContain(secret);
    }
    expect(redacted.error.message).toContain("[REDACTED_CONNECTION_URL]");
    expect(redacted.error.message).toContain("[REDACTED_CREDENTIAL_URL]");
    expect(redacted.error.message).toContain("[REDACTED_DATA_URL]");
    expect(redacted.usage).toEqual({ input_tokens: 5, output_tokens: 7 });
  });

  it("classifies every token-shaped key as secret without path evidence", () => {
    // The key-only predicate has no safe usage/parameters path, so plural shapes stay fail-closed.
    expect(isSecretKey("input_tokens")).toBe(true);
    expect(isSecretKey("output_tokens")).toBe(true);
    expect(isSecretKey("total_tokens")).toBe(true);
    expect(isSecretKey("input_tokens_details")).toBe(true);
    expect(isSecretKey("cached_tokens")).toBe(true);
    expect(isSecretKey("tokenUsage")).toBe(true);
    expect(isSecretKey("token_usage")).toBe(true);
    expect(isSecretKey("access_tokens")).toBe(true);
    expect(isSecretKey("refreshTokens")).toBe(true);
    expect(isSecretKey("session_tokens")).toBe(true);

    expect(isSecretKey("access_token")).toBe(true);
    expect(isSecretKey("accessToken")).toBe(true);
    expect(isSecretKey("refresh_token")).toBe(true);
    expect(isSecretKey("session_token")).toBe(true);
    expect(isSecretKey("token")).toBe(true);
    expect(isSecretKey("Authorization")).toBe(true);
    expect(isSecretKey("api_key")).toBe(true);
    expect(isSecretKey("apiKey")).toBe(true);
    expect(isSecretKey("client_secret")).toBe(true);
    expect(isSecretKey("password")).toBe(true);
    expect(isSecretKey("bearer")).toBe(true);
  });

  it("whitelists only numeric counters on explicit usage paths and numeric max-output parameters", () => {
    const redacted = redactSecrets({
      usage: {
        input_tokens: 10,
        output_tokens: 4,
        total_tokens: 14,
        input_tokens_details: { cached_tokens: 3, access_tokens: "oauth-access" },
        refreshTokens: "oauth-refresh",
        session_tokens: "oauth-session",
        token: "singular-token",
        unknown: { total_tokens: 2, accessToken: "nested-oauth-access" }
      },
      tokenUsage: {
        inputTokens: 20,
        cachedInputTokens: 5,
        outputTokens: 8,
        reasoningTokens: 2,
        totalTokens: 28,
        access_tokens: 999,
        refreshTokens: "refresh"
      },
      token_usage: {
        input_tokens: 30,
        cached_input_tokens: 6,
        output_tokens: 9,
        reasoning_tokens: 3,
        total_tokens: 39,
        session_tokens: "session"
      },
      parameters: {
        maxOutputTokens: 4096,
        max_output_tokens: 2048,
        token: "credential",
        access_tokens: "oauth"
      },
      unsafeParameters: {
        maxOutputTokens: 1024
      },
      invalidUsage: {
        total_tokens: 12
      },
      invalidValues: {
        usage: { input_tokens: "10", totalTokens: "14" },
        parameters: { maxOutputTokens: "4096", max_output_tokens: "2048" }
      }
    }) as Record<string, unknown>;

    expect(redacted.usage).toEqual({
      input_tokens: 10,
      output_tokens: 4,
      total_tokens: 14,
      input_tokens_details: { cached_tokens: 3, access_tokens: "[REDACTED]" },
      refreshTokens: "[REDACTED]",
      session_tokens: "[REDACTED]",
      token: "[REDACTED]",
      unknown: { total_tokens: 2, accessToken: "[REDACTED]" }
    });
    expect(redacted.tokenUsage).toEqual({
      inputTokens: 20,
      cachedInputTokens: 5,
      outputTokens: 8,
      reasoningTokens: 2,
      totalTokens: 28,
      access_tokens: "[REDACTED]",
      refreshTokens: "[REDACTED]"
    });
    expect(redacted.token_usage).toEqual({
      input_tokens: 30,
      cached_input_tokens: 6,
      output_tokens: 9,
      reasoning_tokens: 3,
      total_tokens: 39,
      session_tokens: "[REDACTED]"
    });
    expect(redacted.parameters).toEqual({
      maxOutputTokens: 4096,
      max_output_tokens: 2048,
      token: "[REDACTED]",
      access_tokens: "[REDACTED]"
    });
    expect(redacted.unsafeParameters).toEqual({ maxOutputTokens: "[REDACTED]" });
    expect(redacted.invalidUsage).toEqual({ total_tokens: "[REDACTED]" });
    expect(redacted.invalidValues).toEqual({
      usage: { input_tokens: "[REDACTED]", totalTokens: "[REDACTED]" },
      parameters: { maxOutputTokens: "[REDACTED]", max_output_tokens: "[REDACTED]" }
    });
  });

  it("removes configured MinIO/AWS values and nested credential aliases under model-call-redaction.v1", () => {
    const values = {
      AWS_ACCESS_KEY_ID: "AKIA_SYNTHETIC_1234",
      AWS_SECRET_ACCESS_KEY: "aws-secret-synthetic-5678",
      MINIO_ROOT_USER: "minio-root-user-synthetic",
      MINIO_ROOT_PASSWORD: "minio-root-password-synthetic"
    };
    const redacted = createModelCallRedactor(values)({
      providerConfig: {
        accessKeyId: values.AWS_ACCESS_KEY_ID,
        secretAccessKey: values.AWS_SECRET_ACCESS_KEY,
        credentials: {
          AWS_ACCESS_KEY_ID: values.AWS_ACCESS_KEY_ID,
          AWS_SECRET_ACCESS_KEY: values.AWS_SECRET_ACCESS_KEY,
          MINIO_ROOT_USER: values.MINIO_ROOT_USER,
          MINIO_ROOT_PASSWORD: values.MINIO_ROOT_PASSWORD
        }
      },
      error: {
        message: `AWS_ACCESS_KEY_ID=${values.AWS_ACCESS_KEY_ID} AWS_SECRET_ACCESS_KEY=${values.AWS_SECRET_ACCESS_KEY} MINIO_ROOT_USER=${values.MINIO_ROOT_USER} MINIO_ROOT_PASSWORD=${values.MINIO_ROOT_PASSWORD}`
      },
      usage: { input_tokens: 9, output_tokens: 3, total_tokens: 12 }
    });
    const serialized = JSON.stringify({ redactionVersion: "model-call-redaction.v1", redacted });

    for (const value of Object.values(values)) {
      expect(serialized).not.toContain(value);
    }
    expect(serialized).toContain("model-call-redaction.v1");
    expect(serialized).toContain("[REDACTED]");
    expect(serialized).toContain('"input_tokens":9');
  });

  it("replaces configured-secret object keys with collision-safe opaque placeholders", () => {
    const secret = "configured-key-secret-1234";
    const redacted = createModelCallRedactor({ TEXT_API_KEY: secret })({
      safeSchemaKey: "preserved",
      [`prefix-${secret}-suffix`]: { nested: "first" },
      [secret]: "second",
      "[REDACTED_KEY_1]": "existing-safe-key",
      nested: {
        [`nested-${secret}`]: { usage: { input_tokens: 9 } },
        ordinary: "kept"
      }
    }) as Record<string, unknown>;
    const serialized = JSON.stringify(redacted);

    expect(serialized).not.toContain(secret);
    expect(redacted.safeSchemaKey).toBe("preserved");
    expect(redacted["[REDACTED_KEY_1]"]).toBe("existing-safe-key");
    expect(redacted["[REDACTED_KEY_2]"]).toEqual({ nested: "first" });
    expect(redacted["[REDACTED_KEY_3]"]).toBe("second");
    expect(redacted.nested).toEqual({
      "[REDACTED_KEY_1]": { usage: { input_tokens: 9 } },
      ordinary: "kept"
    });
  });
});
