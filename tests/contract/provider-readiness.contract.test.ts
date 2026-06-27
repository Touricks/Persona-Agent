import { describe, expect, it } from "vitest";

import { createApp } from "../../apps/api/src/app.js";

describe("provider readiness contract", () => {
  it("reports provider readiness without secrets", async () => {
    const app = createApp({
      queueReadiness: () => ({
        ok: true,
        status: "v8-phase-0",
        dependencies: {
          redis: { configured: true, redactedUrl: "redis://localhost:6380", recoverability: "none" },
          provider: {
            status: "provider-healthy",
            endpoint: "https://provider.example/api/v3",
            model: "endpoint_test",
            apiKey: "[redacted]"
          }
        }
      })
    });

    const response = await app.request("/ready");
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(JSON.stringify(json)).toContain("provider-healthy");
    expect(JSON.stringify(json)).toContain("[redacted]");
    expect(JSON.stringify(json)).not.toContain("key_test");
  });
});
