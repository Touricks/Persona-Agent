import { Hono } from "hono";
import { cors } from "hono/cors";

import { errorMiddleware, errorResponse } from "./middleware/errors.js";
import { requestLogging } from "./middleware/logging.js";
import { mountAuditRoutes } from "./routes/audit.js";
import { mountEvidenceWindowRoutes } from "./routes/evidence-windows.js";
import { mountIdentityRoutes } from "./routes/identity.js";
import { mountV8RouteRegistry } from "./routes/index.js";
import { mountObservationRoutes } from "./routes/observations.js";
import { mountPersonaAnswerRoutes } from "./routes/persona-answers.js";
import { createDefaultPersonaDependencies, mountPersonaRoutes } from "./routes/persona.js";
import type { PersonaRouteOptions } from "./routes/persona.js";
import { mountSourceRoutes } from "./routes/sources.js";
import type { SourceRouteOptions } from "./routes/sources.js";
import { mountWorkbenchRoutes } from "./routes/workbench.js";
import { mountWindowExtractionRoutes } from "./routes/window-extractions.js";
import { readApiEnv } from "./env.js";
import { getProviderReadinessProfile, getQueueReadinessProfile } from "./provider.js";
import { getProjectWorkspaceReadiness } from "@persona-agent/local-workspace";

export interface RestartContext {
  product: "Persona Agent";
  status: "v8-phase-0";
  contractSurface: string[];
}

export function getRestartContext(): RestartContext {
  return {
    product: "Persona Agent",
    status: "v8-phase-0",
    contractSurface: [
      "SourceDocument",
      "CanonicalInputMessage",
      "CanonicalTimelineMessage",
      "PersonEntity",
      "SpeakerPersonBinding",
      "AnalysisLens",
      "EvidenceWindow",
      "CandidateObservation",
      "EvidenceRef",
      "ObservationRecord",
      "PersonEvidenceIndex",
      "EvidenceGap",
      "PersonaSnapshot",
      "PersonaRepositoryCommit",
      "PersonaHead",
      "PersonaDocument",
      "PersonaAnswer",
      "AnswerTrace",
      "NumericContentGuardPolicy"
    ]
  };
}

export interface QueueReadinessOptions {
  queueReadiness?: () => Promise<unknown> | unknown;
}

export type ApiAppOptions = SourceRouteOptions & QueueReadinessOptions & PersonaRouteOptions;

export function mountApiRoutes(app: Hono, options: ApiAppOptions = {}): void {
  app.get("/health", (c) => c.json({ ok: true, status: "v8-phase-0" }));
  app.get("/api/health", (c) => c.json({ ok: true, status: "v8-phase-0" }));
  app.get("/ready", async (c) => c.json(options.queueReadiness ? await options.queueReadiness() : defaultReadiness()));
  app.get("/api/ready", async (c) => c.json(options.queueReadiness ? await options.queueReadiness() : defaultReadiness()));
  app.get("/v1/restart-context", (c) => c.json(getRestartContext()));
  mountV8RouteRegistry(app);
  mountSourceRoutes(app, options);
  mountIdentityRoutes(app);
  mountEvidenceWindowRoutes(app);
  mountWindowExtractionRoutes(app);
  mountObservationRoutes(app);
  const persona = options.persona ?? createDefaultPersonaDependencies();
  mountPersonaRoutes(app, { persona });
  mountPersonaAnswerRoutes(app, { persona });
  mountAuditRoutes(app, { persona });
  mountWorkbenchRoutes(app, { persona });
}

function defaultReadiness() {
  const env = readApiEnv();
  return {
    ok: true,
    status: "v8-phase-0",
    dependencies: {
      redis: getQueueReadinessProfile(env),
      provider: getProviderReadinessProfile(env),
      projectWorkspace: getProjectWorkspaceReadiness(env.projectWorkspace)
    }
  };
}

export function createApp(options: ApiAppOptions = {}) {
  const app = new Hono();
  app.use(
    "*",
    cors({
      origin: ["http://localhost:3000", "http://127.0.0.1:3000", "http://127.0.0.1:3100"],
      allowHeaders: ["Content-Type"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "OPTIONS"]
    })
  );
  app.onError((error, c) => errorResponse(c, error));
  app.use("*", errorMiddleware);
  app.use("*", requestLogging);
  mountApiRoutes(app, options);
  return app;
}
