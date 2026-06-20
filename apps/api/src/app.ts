import { Hono } from "hono";
import { cors } from "hono/cors";

import { errorMiddleware, errorResponse } from "./middleware/errors.js";
import { createAttitudeCardRouter, type AttitudeCardRouterOptions } from "./modules/attitude-cards/router.js";
import { createCorrectionRouter, type CorrectionRouterOptions } from "./modules/corrections/router.js";
import { createEvidenceGapRouter, type EvidenceGapRouterOptions } from "./modules/evidence-gaps/router.js";
import { createLearnedPatternRouter, type LearnedPatternRouterOptions } from "./modules/learned-patterns/router.js";
import { createMemoryDocumentRouter, type MemoryDocumentRouterOptions } from "./modules/memory/router.js";
import { requestLogging } from "./middleware/logging.js";
import { createTransferAnswerRouter, type TransferAnswerRouterOptions } from "./modules/transfer-answers/router.js";
import { createWorkspaceRouter, type WorkspaceRouterOptions } from "./modules/workspaces/router.js";

export interface AppOptions {
  attitudeCards?: AttitudeCardRouterOptions;
  corrections?: CorrectionRouterOptions;
  evidenceGaps?: EvidenceGapRouterOptions;
  learnedPatterns?: LearnedPatternRouterOptions;
  memory?: MemoryDocumentRouterOptions;
  transferAnswers?: TransferAnswerRouterOptions;
  workspaces?: WorkspaceRouterOptions;
}

export function mountApiRoutes(app: Hono, options: AppOptions = {}): void {
  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.route("/api/workspaces", createWorkspaceRouter(options.workspaces));
  app.route("/api/workspaces", createAttitudeCardRouter(options.attitudeCards));
  app.route("/api/workspaces", createCorrectionRouter(options.corrections));
  app.route("/api/workspaces", createEvidenceGapRouter(options.evidenceGaps));
  app.route("/api/workspaces", createLearnedPatternRouter(options.learnedPatterns));
  app.route("/api/workspaces", createMemoryDocumentRouter(options.memory));
  app.route("/api/workspaces", createTransferAnswerRouter(options.transferAnswers));
  app.get("/v1/restart-context", (c) =>
    c.json({
      product: "Persona Agent",
      status: "restart",
      currentPrd: "PRD.md",
      mvpLoop: [
        "upload transcript",
        "bind speakers",
        "review attitude cards",
        "ask transfer question",
        "show evidence-bounded guidance"
      ]
    })
  );
}

export function createApp(options: AppOptions = {}) {
  const app = new Hono();
  app.use(
    "*",
    cors({
      origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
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
