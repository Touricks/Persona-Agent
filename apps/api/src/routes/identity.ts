import { createHash } from "node:crypto";

import type { Hono } from "hono";
import {
  analysisLensResponseSchema,
  correctionCanonicalMessageRequestSchema,
  correctionCanonicalMessageResponseSchema,
  createAnalysisLensRequestSchema,
  createPersonRequestSchema,
  personResponseSchema,
  personEntitySchema,
  speakerBindingRequestSchema,
  speakerBindingResponseSchema,
  analysisLensSchema
} from "@persona-agent/contracts";
import { confirmSpeakerBinding, correctionToCanonicalInputMessage } from "@persona-agent/persona-core";

import { parseJson } from "../middleware/validation.js";

export function mountIdentityRoutes(app: Hono): void {
  app.post("/api/workspaces/:workspaceId/people", async (c) => {
    const parsed = await parseJson(c, createPersonRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const now = new Date().toISOString();
    const person = personEntitySchema.parse({
      id: createStablePersonId(c.req.param("workspaceId"), parsed.data.displayName),
      workspaceId: c.req.param("workspaceId"),
      displayName: parsed.data.displayName,
      aliases: parsed.data.aliases ?? [],
      personType: parsed.data.personType ?? "known_person",
      createdAt: now,
      updatedAt: now
    });

    return c.json(personResponseSchema.parse({ data: { person } }));
  });

  app.post("/api/workspaces/:workspaceId/speaker-bindings", async (c) => {
    const parsed = await parseJson(c, speakerBindingRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const result = confirmSpeakerBinding({
      workspaceId: c.req.param("workspaceId"),
      sourceDocumentId: parsed.data.sourceDocumentId,
      sourceSpeakerLabel: parsed.data.sourceSpeakerLabel,
      action: parsed.data.action,
      confirmedAt: new Date().toISOString(),
      ...(parsed.data.personId ? { personId: parsed.data.personId } : {}),
      ...(parsed.data.displayName ? { displayName: parsed.data.displayName } : {})
    });

    return c.json(speakerBindingResponseSchema.parse({ data: result }));
  });

  app.post("/api/workspaces/:workspaceId/analysis-lenses", async (c) => {
    const parsed = await parseJson(c, createAnalysisLensRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const now = new Date().toISOString();
    const analysisLens = analysisLensSchema.parse({
      id: createStableAnalysisLensId(c.req.param("workspaceId"), parsed.data.name),
      workspaceId: c.req.param("workspaceId"),
      name: parsed.data.name,
      purpose: parsed.data.purpose,
      targetPersonIds: parsed.data.targetPersonIds,
      contextPersonIds: parsed.data.contextPersonIds,
      excludedPersonIds: parsed.data.excludedPersonIds,
      createdAt: now,
      updatedAt: now,
      ...(parsed.data.perspectivePersonId ? { perspectivePersonId: parsed.data.perspectivePersonId } : {})
    });

    return c.json(analysisLensResponseSchema.parse({ data: { analysisLens } }));
  });

  app.post("/api/workspaces/:workspaceId/corrections", async (c) => {
    const parsed = await parseJson(c, correctionCanonicalMessageRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const message = correctionToCanonicalInputMessage({
      correctionId: parsed.data.correctionId,
      speaker: parsed.data.speaker,
      text: parsed.data.text,
      timestamp: new Date().toISOString(),
      ...(parsed.data.replyTo ? { replyTo: parsed.data.replyTo } : {})
    });

    return c.json(correctionCanonicalMessageResponseSchema.parse({ data: { message } }));
  });
}

function createStablePersonId(workspaceId: string, displayName: string): string {
  return `person_${stableHash(workspaceId, displayName)}`;
}

function createStableAnalysisLensId(workspaceId: string, name: string): string {
  return `lens_${stableHash(workspaceId, name)}`;
}

function stableHash(...parts: string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}
