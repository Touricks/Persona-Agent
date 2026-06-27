import type { Hono } from "hono";
import {
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema,
  providerTraceCreateRequestSchema,
  providerTraceCreateResponseSchema,
  windowExtractionParseRequestSchema,
  windowExtractionParseResponseSchema,
  type PersonaDomain
} from "@persona-agent/contracts";
import { buildProviderTraceRecord } from "@persona-agent/ai";

import { parseJson } from "../middleware/validation.js";

export function mountWindowExtractionRoutes(app: Hono): void {
  app.post("/api/workspaces/:workspaceId/window-extractions", async (c) => {
    const parsed = await parseJson(c, windowExtractionParseRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    return c.json(
      windowExtractionParseResponseSchema.parse({
        data: {
          parsedOutput: parseProviderOutputForDomain(parsed.data.domain, parsed.data.output)
        }
      })
    );
  });

  app.post("/api/workspaces/:workspaceId/provider-traces", async (c) => {
    const parsed = await parseJson(c, providerTraceCreateRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }
    const traceInput = {
      workspaceId: c.req.param("workspaceId"),
      providerTraceId: parsed.data.providerTraceId,
      provider: parsed.data.provider,
      model: parsed.data.model,
      requestId: parsed.data.requestId,
      domain: parsed.data.domain,
      schemaVersion: parsed.data.schemaVersion,
      evidenceWindowId: parsed.data.evidenceWindowId,
      requestBody: parsed.data.requestBody,
      rawOutput: parsed.data.rawOutput,
      validationStatus: parsed.data.validationStatus,
      ...(typeof parsed.data.retryCount === "number" ? { retryCount: parsed.data.retryCount } : {}),
      ...(typeof parsed.data.tokenCost === "number" ? { tokenCost: parsed.data.tokenCost } : {}),
      createdAt: new Date().toISOString()
    };

    return c.json(
      providerTraceCreateResponseSchema.parse({
        data: {
          providerTrace: buildProviderTraceRecord(traceInput)
        }
      })
    );
  });
}

function parseProviderOutputForDomain(domain: PersonaDomain, output: unknown) {
  switch (domain) {
    case "core":
      return coreWindowOutputSchema.parse(output);
    case "dialogue":
      return dialogueWindowOutputSchema.parse(output);
    case "decision":
      return decisionWindowOutputSchema.parse(output);
    case "relationship":
      return relationshipWindowOutputSchema.parse(output);
    case "topic":
      return topicWindowOutputSchema.parse(output);
  }
}
