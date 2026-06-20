import { Hono } from "hono";

import { createEvidenceGapService, type EvidenceGapService } from "./service.js";

export interface EvidenceGapRouterOptions {
  service?: EvidenceGapService;
}

export function createEvidenceGapRouter(options: EvidenceGapRouterOptions = {}) {
  const router = new Hono();
  const service = options.service ?? createEvidenceGapService();

  router.get("/:workspaceId/evidence-gaps", async (c) => {
    return c.json(await service.list(c.req.param("workspaceId")));
  });

  return router;
}
