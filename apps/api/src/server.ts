import { serve } from "@hono/node-server";

import { createApp } from "./app.js";
import { readApiEnv } from "./env.js";
import { getProviderEnvironmentProfile, maybeCreateProviderFromApiEnv } from "./provider.js";

const env = readApiEnv();
const provider = maybeCreateProviderFromApiEnv(env);
const providerProfile = getProviderEnvironmentProfile(env);
const app = createApp({
  transferAnswers: provider ? { provider } : {}
});

serve({ fetch: app.fetch, port: env.port }, (info) => {
  console.log(`Persona Agent API listening on http://localhost:${info.port}`);
  if (providerProfile.healthStatus !== "healthy") {
    console.log(`Persona Agent provider unavailable: ${providerProfile.reason}`);
  }
});
