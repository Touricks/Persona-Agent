import { serve } from "@hono/node-server";

import { createApp } from "./app.js";
import { readApiEnv } from "./env.js";
import { getProviderEnvironmentProfile } from "./provider.js";
import { getProjectWorkspaceReadiness } from "@persona-agent/local-workspace";

const env = readApiEnv();
const providerProfile = getProviderEnvironmentProfile(env);
const projectWorkspaceProfile = getProjectWorkspaceReadiness(env.projectWorkspace);
const app = createApp();

serve({ fetch: app.fetch, port: env.port }, (info) => {
  console.log(`Persona Agent API listening on http://localhost:${info.port}`);
  console.log(
    `Persona Agent project workspace ${projectWorkspaceProfile.status}: ${projectWorkspaceProfile.personDirectory} (${projectWorkspaceProfile.configurationSource})`
  );
  if (providerProfile.healthStatus !== "healthy") {
    console.log(`Persona Agent provider unavailable: ${providerProfile.reason}`);
  }
});
