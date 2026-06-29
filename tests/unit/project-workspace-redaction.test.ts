import { describe, expect, it } from "vitest";

import { redactProjectWorkspaceValue } from "@persona-agent/local-workspace";

describe("project workspace redaction", () => {
  it("redacts secret-like keys recursively while preserving non-secret values", () => {
    const redacted = redactProjectWorkspaceValue({
      apiKey: "secret-key",
      headers: {
        Authorization: "Bearer secret",
        "x-safe": "visible"
      },
      nested: [{ token: "secret-token", totalTokens: 42 }],
      providerCredentials: { password: "secret-password" }
    });

    expect(redacted).toEqual({
      apiKey: "[redacted]",
      headers: {
        Authorization: "[redacted]",
        "x-safe": "visible"
      },
      nested: [{ token: "[redacted]", totalTokens: 42 }],
      providerCredentials: "[redacted]"
    });
  });
});
