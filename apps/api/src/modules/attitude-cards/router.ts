import { Hono } from "hono";
import { reviewAttitudeCardRequestSchema } from "@persona-agent/contracts";

import { parseJson } from "../../middleware/validation.js";
import { createAttitudeCardService, type AttitudeCardService } from "./service.js";

export interface AttitudeCardRouterOptions {
  service?: AttitudeCardService;
}

export function createAttitudeCardRouter(options: AttitudeCardRouterOptions = {}) {
  const router = new Hono();
  const service = options.service ?? createAttitudeCardService();

  router.get("/:workspaceId/attitude-cards", async (c) => {
    return c.json(await service.list(c.req.param("workspaceId")));
  });

  router.patch("/:workspaceId/attitude-cards/:cardId", async (c) => {
    const body = await parseJson(c, reviewAttitudeCardRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.review(c.req.param("workspaceId"), c.req.param("cardId"), body.data));
  });

  return router;
}
