import type { Hono } from "hono";
import { sourceImportRequestSchema, sourceImportResponseSchema } from "@persona-agent/contracts";
import { normalizeSourceImport } from "@persona-agent/persona-core";

import { parseJson } from "../middleware/validation.js";

export function mountSourceRoutes(app: Hono): void {
  app.post("/api/workspaces/:workspaceId/sources", async (c) => {
    const parsed = await parseJson(c, sourceImportRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = normalizeSourceImport({
      workspaceId: c.req.param("workspaceId"),
      importFormat: parsed.data.importFormat,
      rawText: parsed.data.rawText,
      createdAt: new Date().toISOString(),
      ...(parsed.data.filename ? { filename: parsed.data.filename } : {}),
      ...(parsed.data.language ? { language: parsed.data.language } : {})
    });

    return c.json(
      sourceImportResponseSchema.parse({
        data: {
          sourceDocument: result.sourceDocument,
          canonicalMessages: result.canonicalMessages,
          timelineMessages: result.timelineMessages,
          importQuality: result.importQuality,
          speakerBindings: result.speakerBindings
        }
      })
    );
  });
}
