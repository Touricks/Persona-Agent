import { Hono } from "hono";
import {
  createWorkspaceRequestSchema,
  submitSpeakerBindingRequestSchema,
  uploadSourceDocumentRequestSchema
} from "@persona-agent/contracts";

import { parseJson } from "../../middleware/validation.js";
import { createWorkspaceService, type WorkspaceService } from "./service.js";

export interface WorkspaceRouterOptions {
  service?: WorkspaceService;
}

export function createWorkspaceRouter(options: WorkspaceRouterOptions = {}) {
  const router = new Hono();
  const service = options.service ?? createWorkspaceService();

  router.post("/", async (c) => {
    const body = await parseJson(c, createWorkspaceRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.createWorkspace(body.data));
  });

  router.post("/:workspaceId/source-documents", async (c) => {
    const body = await parseJson(c, uploadSourceDocumentRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.uploadSourceDocument(c.req.param("workspaceId"), body.data));
  });

  router.get("/:workspaceId/timeline", async (c) => {
    return c.json(await service.getTimeline(c.req.param("workspaceId")));
  });

  router.put("/:workspaceId/speaker-bindings", async (c) => {
    const body = await parseJson(c, submitSpeakerBindingRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.submitSpeakerBindings(c.req.param("workspaceId"), body.data));
  });

  return router;
}
