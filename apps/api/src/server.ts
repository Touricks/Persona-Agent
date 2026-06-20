import { serve } from "@hono/node-server";

import { createApp } from "./app.js";
import { readApiEnv } from "./env.js";

const env = readApiEnv();
const app = createApp();

serve({ fetch: app.fetch, port: env.port }, (info) => {
  console.log(`Persona Agent API listening on http://localhost:${info.port}`);
});
