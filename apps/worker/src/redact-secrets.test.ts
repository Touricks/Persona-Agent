// Unit tests for the shared worker-side secret redaction. 095: the "token" match must stay precise —
// plural token-usage counts (ark response.usage) must remain readable in the trace payload while
// singular credential tokens and header/api-key/secret fields stay redacted.
import { describe, expect, it } from "vitest";
import { isSecretKey, redactSecrets } from "./redact-secrets";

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

  it("classifies plural usage keys as non-secret and singular credential keys as secret", () => {
    // Non-secret (plural usage counts).
    expect(isSecretKey("input_tokens")).toBe(false);
    expect(isSecretKey("output_tokens")).toBe(false);
    expect(isSecretKey("total_tokens")).toBe(false);
    expect(isSecretKey("input_tokens_details")).toBe(false);
    expect(isSecretKey("cached_tokens")).toBe(false);

    // Secret (singular credential tokens + credential fields).
    expect(isSecretKey("access_token")).toBe(true);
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
});
