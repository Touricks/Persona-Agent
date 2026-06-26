import { Hono } from "hono";
import { cors } from "hono/cors";

import { errorMiddleware, errorResponse } from "./middleware/errors.js";
import { requestLogging } from "./middleware/logging.js";

export interface RestartContext {
  product: "Persona Agent";
  status: "v8-phase-0";
  currentPrd: "PRD.md";
  appendix: "docs/prd/Appendix_v8.md";
  activeSpec: null;
  nextSpec: "specs/003-evidence-grounded-persona-memory";
  contractSurface: string[];
}

export function getRestartContext(): RestartContext {
  return {
    product: "Persona Agent",
    status: "v8-phase-0",
    currentPrd: "PRD.md",
    appendix: "docs/prd/Appendix_v8.md",
    activeSpec: null,
    nextSpec: "specs/003-evidence-grounded-persona-memory",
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
      "PersonaSnapshot",
      "PersonaRepositoryCommit",
      "PersonaHead",
      "PersonaDocument",
      "NumericContentGuardPolicy"
    ]
  };
}

export function mountApiRoutes(app: Hono): void {
  app.get("/health", (c) => c.json({ ok: true, status: "v8-phase-0" }));
  app.get("/api/health", (c) => c.json({ ok: true, status: "v8-phase-0" }));
  app.get("/v1/restart-context", (c) => c.json(getRestartContext()));
}

export function createApp() {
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
  mountApiRoutes(app);
  return app;
}
