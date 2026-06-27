import { describe, expect, it } from "vitest";

import { createApp } from "../../apps/api/src/app.js";

describe("ready route contract", () => {
  it("returns queue readiness without leaking secrets", async () => {
    const app = createApp({
      queueReadiness: async () => ({
        ok: false,
        dependencies: {
          redis: {
            ok: false,
            redactedUrl: "redis://localhost:6380/0",
            errorCode: "dependency_unavailable",
            recoverability: "retry"
          }
        }
      })
    });

    const response = await app.request("/ready");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ ok: false });
    expect(JSON.stringify(body)).not.toContain("persona_agent");
    expect(JSON.stringify(body)).not.toContain("@localhost");
  });
});
