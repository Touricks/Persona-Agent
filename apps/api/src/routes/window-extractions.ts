import type { Hono } from "hono";
import {
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema,
	  providerTraceCreateRequestSchema,
	  providerTraceCreateResponseSchema,
	  providerTraceListResponseSchema,
	  windowExtractionParseRequestSchema,
	  windowExtractionParseResponseSchema,
	  type PersonaDomain
	} from "@persona-agent/contracts";
	import { buildProviderTraceRecord } from "@persona-agent/ai";
import { createDatabase, createPostgresEvidenceRepository, runCoreMigrations, type ProviderTraceRow } from "@persona-agent/db";

import { parseJson } from "../middleware/validation.js";
import { readApiEnv } from "../env.js";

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

	    const trace = buildProviderTraceRecord(traceInput);
	    const database = createDatabase({ connectionString: readApiEnv().databaseUrl });
	    try {
	      await runCoreMigrations(database);
	      const repository = createPostgresEvidenceRepository(database);
	      const saved = await repository.saveProviderTrace({
	        id: trace.id,
	        workspaceId: trace.workspaceId,
	        provider: trace.provider,
	        model: trace.model,
	        requestId: trace.requestId,
	        providerResponseId: trace.providerResponseId ?? null,
	        domain: trace.domain,
	        schemaVersion: trace.schemaVersion,
	        policyVersion: trace.policyVersion ?? null,
	        evidenceWindowId: trace.evidenceWindowId,
	        requestBody: trace.requestBody,
	        rawOutput: trace.rawOutput,
	        validationStatus: trace.validationStatus,
	        traceStatus: trace.traceStatus,
	        parseStatus: trace.parseStatus,
	        rawOutputAuditStatus: trace.rawOutputAuditStatus,
	        redactedError: trace.redactedError ?? null,
	        retryCount: trace.retryCount,
	        tokenCost: trace.tokenCost ?? null,
	        latencyMs: trace.latencyMs ?? null,
	        createdAt: new Date(trace.createdAt)
	      });
	      return c.json(
	        providerTraceCreateResponseSchema.parse({
	          data: {
	            providerTrace: providerTraceRowToContract(saved)
	          }
	        })
	      );
	    } finally {
	      await database.close();
	    }
	  });

	  app.get("/api/workspaces/:workspaceId/provider-traces", async (c) => {
	    const database = createDatabase({ connectionString: readApiEnv().databaseUrl });
	    try {
	      await runCoreMigrations(database);
	      const repository = createPostgresEvidenceRepository(database);
	      const rows = await repository.listProviderTraceSummaries({ workspaceId: c.req.param("workspaceId") });
	      return c.json(
	        providerTraceListResponseSchema.parse({
	          data: {
	            providerTraces: rows.map(providerTraceRowToAuditSummary)
	          }
	        })
	      );
	    } finally {
	      await database.close();
	    }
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

function providerTraceRowToContract(row: ProviderTraceRow) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider,
    model: row.model,
    requestId: row.requestId,
    ...(row.providerResponseId ? { providerResponseId: row.providerResponseId } : {}),
    domain: row.domain,
    schemaVersion: row.schemaVersion,
    ...(row.policyVersion ? { policyVersion: row.policyVersion } : {}),
    evidenceWindowId: row.evidenceWindowId,
    requestBody: row.requestBody,
    rawOutput: row.rawOutput,
    validationStatus: row.validationStatus,
    traceStatus: row.traceStatus,
    parseStatus: row.parseStatus,
    rawOutputAuditStatus: row.rawOutputAuditStatus,
    ...(row.redactedError ? { redactedError: row.redactedError } : {}),
    retryCount: row.retryCount,
    ...(typeof row.tokenCost === "number" ? { tokenCost: row.tokenCost } : {}),
    ...(typeof row.latencyMs === "number" ? { latencyMs: row.latencyMs } : {}),
    createdAt: row.createdAt.toISOString()
  };
}

function providerTraceRowToAuditSummary(row: ProviderTraceRow) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    provider: row.provider,
    model: row.model,
    requestId: row.requestId,
    ...(row.providerResponseId ? { providerResponseId: row.providerResponseId } : {}),
    domain: row.domain,
    schemaVersion: row.schemaVersion,
    ...(row.policyVersion ? { policyVersion: row.policyVersion } : {}),
    evidenceWindowId: row.evidenceWindowId,
    traceStatus: row.traceStatus,
    parseStatus: row.parseStatus,
    rawOutputAuditStatus: row.rawOutputAuditStatus,
    ...(row.redactedError ? { redactedError: row.redactedError } : {}),
    retryCount: row.retryCount,
    ...(typeof row.tokenCost === "number" ? { tokenCost: row.tokenCost } : {}),
    ...(typeof row.latencyMs === "number" ? { latencyMs: row.latencyMs } : {}),
    createdAt: row.createdAt.toISOString()
  };
}
