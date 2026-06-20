import { Hono } from "hono";
import { createFeedbackRequestSchema } from "@persona-agent/contracts";

import { parseJson } from "../../middleware/validation.js";
import { createCorrectionService, type CorrectionService } from "./service.js";

export interface CorrectionRouterOptions {
  service?: CorrectionService;
}

export function createCorrectionRouter(options: CorrectionRouterOptions = {}) {
  const router = new Hono();
  const service = options.service ?? createCorrectionService();

  router.post("/:workspaceId/transfer-answers/:answerId/feedback", async (c) => {
    const body = await parseJson(c, createFeedbackRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.createFeedback(c.req.param("workspaceId"), c.req.param("answerId"), body.data));
  });

  router.get("/:workspaceId/corrections", async (c) => {
    return c.json(await service.list(c.req.param("workspaceId")));
  });

  router.patch("/:workspaceId/corrections/:correctionId/revoke", async (c) => {
    return c.json(await service.revoke(c.req.param("workspaceId"), c.req.param("correctionId")));
  });

  return router;
}
