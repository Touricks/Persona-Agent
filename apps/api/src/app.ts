import { Hono } from "hono";
import { cors } from "hono/cors";

import { errorMiddleware } from "./middleware/errors.js";
import { requestLogging } from "./middleware/logging.js";

export function createApp() {
  const app = new Hono();
  app.use(
    "*",
    cors({
      origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
      allowHeaders: ["Content-Type"],
      allowMethods: ["GET", "POST", "PATCH", "OPTIONS"]
    })
  );
  app.use("*", errorMiddleware);
  app.use("*", requestLogging);
  app.get("/health", (c) => c.json({ ok: true }));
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
  return app;
}
