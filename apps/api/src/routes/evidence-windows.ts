import type { Hono } from "hono";
import { evidenceWindowBuildRequestSchema, evidenceWindowBuildResponseSchema } from "@persona-agent/contracts";
import { buildEvidenceWindows } from "@persona-agent/persona-core";

import { parseJson } from "../middleware/validation.js";

export function mountEvidenceWindowRoutes(app: Hono): void {
  app.post("/api/workspaces/:workspaceId/evidence-windows/build", async (c) => {
    const parsed = await parseJson(c, evidenceWindowBuildRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const evidenceWindows = buildEvidenceWindows({
      workspaceId: c.req.param("workspaceId"),
      sourceDocumentId: parsed.data.sourceDocumentId,
      timeline: parsed.data.timelineMessages,
      speakerBindings: parsed.data.speakerBindings,
      policy: parsed.data.policy,
      createdAt: new Date().toISOString()
    });

    return c.json(
      evidenceWindowBuildResponseSchema.parse({
        data: {
          evidenceWindows
        }
      })
    );
  });
}
