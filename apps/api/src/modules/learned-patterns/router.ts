import { Hono } from "hono";

import { createLearnedPatternService, type LearnedPatternService } from "./service.js";

export interface LearnedPatternRouterOptions {
  service?: LearnedPatternService;
}

export function createLearnedPatternRouter(options: LearnedPatternRouterOptions = {}) {
  const router = new Hono();
  const service = options.service ?? createLearnedPatternService();

  router.get("/:workspaceId/learned-patterns/summary", async (c) => {
    return c.json(await service.getSummary(c.req.param("workspaceId")));
  });

  return router;
}
