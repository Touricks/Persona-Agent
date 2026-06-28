import { describe, expect, it } from "vitest";

import { redactSensitiveValues } from "@persona-agent/local-trace";

describe("local trace redaction", () => {
  it("recursively redacts credentials while preserving normal payload fields", () => {
    expect(
      redactSensitiveValues({
        Authorization: "Bearer secret",
        api_key: "secret",
        nested: {
          token: "secret",
          password: "secret",
          visible: "keep"
        },
        list: [{ apiKey: "secret" }, { text: "safe" }]
      })
    ).toEqual({
      Authorization: "[redacted]",
      api_key: "[redacted]",
      nested: {
        token: "[redacted]",
        password: "[redacted]",
        visible: "keep"
      },
      list: [{ apiKey: "[redacted]" }, { text: "safe" }]
    });
  });
});
