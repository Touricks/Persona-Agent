import { Hono } from "hono";
import { askTransferQuestionRequestSchema } from "@persona-agent/contracts";
import type { LlmProvider } from "@persona-agent/ai";

import { parseJson } from "../../middleware/validation.js";
import {
  createTransferAnswerService,
  previewTransferAnswerRequestSchema,
  type TransferAnswerService
} from "./service.js";

export interface TransferAnswerRouterOptions {
  provider?: LlmProvider;
  service?: TransferAnswerService;
}

export function createTransferAnswerRouter(options: TransferAnswerRouterOptions = {}) {
  const router = new Hono();
  const service =
    options.service ??
    createTransferAnswerService(options.provider ? { provider: options.provider } : {});

  router.post("/:workspaceId/transfer-questions", async (c) => {
    const body = await parseJson(c, askTransferQuestionRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.ask(c.req.param("workspaceId"), body.data));
  });

  router.get("/:workspaceId/transfer-questions/:questionId/answer", async (c) => {
    return c.json(await service.getAnswer(c.req.param("workspaceId"), c.req.param("questionId")));
  });

  router.post("/:workspaceId/transfer-answer-preview", async (c) => {
    const body = await parseJson(c, previewTransferAnswerRequestSchema);
    if (!body.ok) {
      return body.response;
    }
    return c.json(await service.preview(c.req.param("workspaceId"), body.data));
  });

  return router;
}
