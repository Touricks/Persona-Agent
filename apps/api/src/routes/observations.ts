import type { Hono } from "hono";
import { observationValidationRequestSchema, observationValidationResponseSchema } from "@persona-agent/contracts";
import { validateCandidateObservationEvidence } from "@persona-agent/persona-core";

import { parseJson } from "../middleware/validation.js";

export function mountObservationRoutes(app: Hono): void {
  app.post("/api/workspaces/:workspaceId/observations/validate", async (c) => {
    const parsed = await parseJson(c, observationValidationRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = validateCandidateObservationEvidence({
      workspaceId: c.req.param("workspaceId"),
      sourceDocumentId: parsed.data.sourceDocumentId,
      personId: parsed.data.personId,
      evidenceWindow: parsed.data.evidenceWindow,
      timeline: parsed.data.timelineMessages,
      candidate: parsed.data.candidate,
      domain: parsed.data.domain,
      patternKey: parsed.data.patternKey,
      createdAt: new Date().toISOString()
    });

    if (!result.ok) {
      return c.json(
        observationValidationResponseSchema.parse({
          data: {
            evidenceRefs: [],
            counterEvidenceRefs: [],
            rejected: {
              reason: result.reason,
              ...(result.numericViolations ? { numericViolations: result.numericViolations } : {})
            }
          }
        })
      );
    }

    return c.json(
      observationValidationResponseSchema.parse({
        data: {
          observationRecord: result.observationRecord,
          evidenceRefs: result.evidenceRefs,
          counterEvidenceRefs: result.counterEvidenceRefs
        }
      })
    );
  });
}
