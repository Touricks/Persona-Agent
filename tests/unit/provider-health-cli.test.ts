import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

import { providerAvailabilityResultSchema } from "@persona-agent/contracts";

describe("provider health checker CLI", () => {
  it("fails explicitly when provider environment is incomplete", () => {
    const result = spawnSync(process.execPath, ["scripts/check-provider-health.mjs"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        PERSONA_AGENT_SKIP_ENV_FILE: "1",
        TEXT_BASE_URL: "",
        TEXT_ENDPOINT_ID: "",
        TEXT_API_KEY: ""
      }
    });

    expect(result.status).toBe(1);
    const payload = providerAvailabilityResultSchema.parse(JSON.parse(result.stdout));
    expect(payload).toMatchObject({
      status: "provider-unavailable",
      reason: "missing-env",
      endpoint: null,
      model: null,
      apiKey: null,
      missing: ["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY"]
    });
  });

  it("redacts configured provider credentials in diagnostics", () => {
    const result = spawnSync(process.execPath, ["scripts/check-provider-health.mjs"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: {
        ...process.env,
        PERSONA_AGENT_SKIP_ENV_FILE: "1",
        TEXT_BASE_URL: "",
        TEXT_ENDPOINT_ID: "endpoint_test",
        TEXT_API_KEY: "key_should_not_leak"
      }
    });

    expect(result.status).toBe(1);
    const payload = providerAvailabilityResultSchema.parse(JSON.parse(result.stdout));
    expect(payload).toMatchObject({
      status: "provider-unavailable",
      reason: "missing-env",
      endpoint: null,
      model: "endpoint_test",
      apiKey: "[redacted]",
      missing: ["TEXT_BASE_URL"]
    });
    expect(result.stdout).not.toContain("key_should_not_leak");
  });
});
