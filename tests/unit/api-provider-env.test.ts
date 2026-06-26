import { describe, expect, it } from "vitest";

import { readApiEnv } from "../../apps/api/src/env.js";
import {
  createProviderConfigFromApiEnv,
  getProviderEnvironmentProfile
} from "../../apps/api/src/provider.js";

describe("API provider environment", () => {
  it("reports a healthy provider profile from TEXT provider keys", () => {
    const env = readApiEnv({
      TEXT_BASE_URL: "https://provider.example/v1",
      TEXT_ENDPOINT_ID: "persona-demo-model",
      TEXT_API_KEY: "secret"
    } as NodeJS.ProcessEnv);

    const config = createProviderConfigFromApiEnv(env);

    expect(config).toMatchObject({
      apiKey: "secret",
      profile: {
        providerName: "text",
        model: "persona-demo-model",
        endpoint: "https://provider.example/v1",
        healthStatus: "healthy"
      }
    });
  });

  it("reports an explicit unavailable profile when credentials are missing", () => {
    const env = readApiEnv({
      TEXT_BASE_URL: "https://provider.example/v1",
      TEXT_ENDPOINT_ID: "model"
    } as NodeJS.ProcessEnv);

    const profile = getProviderEnvironmentProfile(env);

    expect(profile).toMatchObject({
      providerName: "text",
      model: "model",
      endpoint: "https://provider.example/v1",
      hasCredentials: false,
      healthStatus: "unhealthy"
    });
    expect(profile.reason).toContain("TEXT_API_KEY");
  });
});
