import { Hono } from "hono";

import { createMemoryDocumentService, type MemoryDocumentService } from "./service.js";

export interface MemoryDocumentRouterOptions {
  service?: MemoryDocumentService;
}

export function createMemoryDocumentRouter(options: MemoryDocumentRouterOptions = {}) {
  const router = new Hono();
  const service = options.service ?? createMemoryDocumentService();

  router.get("/:workspaceId/memory/document", async (c) => {
    return c.json(await service.getDocument(c.req.param("workspaceId")));
  });

  return router;
}
