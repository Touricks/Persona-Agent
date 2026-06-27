import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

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
    expect(result.stdout).toContain("provider-unavailable");
    expect(result.stdout).toContain("TEXT_BASE_URL");
    expect(result.stdout).toContain("TEXT_ENDPOINT_ID");
    expect(result.stdout).toContain("TEXT_API_KEY");
  });
});
