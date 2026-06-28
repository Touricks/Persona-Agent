import type { Context, Hono } from "hono";
import { apiErrorResponseSchema, personaAnswerRequestSchema, personaAnswerResponseSchema } from "@persona-agent/contracts";
import {
  buildPersonaAnswerProviderTrace,
  buildPersonaGroundedAnswerRequest,
  createResponsesProviderClient,
  parsePersonaGroundedAnswerOutput,
  runPersonaGroundedAnswerProvider
} from "@persona-agent/ai";
import { createLocalTraceWriter } from "@persona-agent/local-trace";
import { buildPersonaAnswerRecords, retrievePersonaAnswerEvidence } from "@persona-agent/persona-core";
import { getPersonaGroundedAnswerSurface } from "@persona-agent/provider-surface";

import { readApiEnv } from "../env.js";
import { parseJson } from "../middleware/validation.js";
import { createProviderConfigFromApiEnv, getProviderEnvironmentProfile } from "../provider.js";
import { createDefaultPersonaDependencies, type PersonaRouteOptions } from "./persona.js";

const defaultAnswerPolicyVersion = "answer-policy-v1";

export function mountPersonaAnswerRoutes(app: Hono, options: PersonaRouteOptions = {}): void {
  const dependencies = options.persona ?? createDefaultPersonaDependencies();

  app.post("/api/workspaces/:workspaceId/persona-answers", async (c) => {
    const parsed = await parseJson(c, personaAnswerRequestSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    await dependencies.ensureReady?.();
    const workspaceId = c.req.param("workspaceId");
    const personaDocument = parsed.data.personaCommitId
      ? await dependencies.personaRepository.getDocument(workspaceId, parsed.data.personId, parsed.data.personaCommitId)
      : await dependencies.personaRepository.getActiveDocument(workspaceId, parsed.data.personId);
    if (!personaDocument) {
      return personaDocumentUnavailable(c, parsed.data.personaCommitId ? "Requested PersonaDocument was not found." : "No active PersonaDocument exists for this person.");
    }

    const generatedAt = new Date().toISOString();
    const policyVersion = parsed.data.policyVersion ?? defaultAnswerPolicyVersion;
    const retrieval = retrievePersonaAnswerEvidence({
      personaDocument,
      question: parsed.data.question
    });
    const initialRecords = buildPersonaAnswerRecords({
      personaDocument,
      question: parsed.data.question,
      answer: "No answer is available from the selected commit because no evidence was retrieved.",
      ...(parsed.data.requestedMode ? { requestedMode: parsed.data.requestedMode } : {}),
      retrieval,
      policyVersion,
      generatedAt
    });

    if (initialRecords.answer.mode === "no_answer") {
      return c.json(
        personaAnswerResponseSchema.parse({
          data: {
            answer: initialRecords.answer,
            trace: initialRecords.trace
          }
        })
      );
    }

    const env = readApiEnv();
    const providerConfig = createProviderConfigFromApiEnv(env);
    if (!providerConfig) {
      const profile = getProviderEnvironmentProfile(env);
      return providerUnavailable(c, profile.reason ?? "missing provider configuration");
    }

    const client = createResponsesProviderClient({
      baseUrl: providerConfig.profile.endpoint,
      endpointId: providerConfig.profile.model,
      apiKey: providerConfig.apiKey
    });
    const localTraceWriter = await createLocalTraceWriter(env.localTrace);
    const providerSurface = getPersonaGroundedAnswerSurface();
    const providerRequest = buildPersonaGroundedAnswerRequest({
      personaDocument,
      question: parsed.data.question,
      mode: initialRecords.answer.mode,
      retrievedPatternIds: initialRecords.trace.retrievedPatternIds,
      retrievedEvidenceRefIds: initialRecords.trace.retrievedEvidenceRefIds,
      evidenceGapIds: initialRecords.trace.evidenceGapIds,
      boundaryNotes: initialRecords.trace.boundaryNotes,
      schemaName: "persona_answer_output_v1"
    });
    let providerResult: Awaited<ReturnType<typeof runPersonaGroundedAnswerProvider>>;
    try {
      providerResult = await runPersonaGroundedAnswerProvider({ client, request: providerRequest });
    } catch (error) {
      await localTraceWriter.writeModelCall({
        timestamp: generatedAt,
        traceId: `trace_answer-${Date.now().toString(36)}`,
        workspaceId,
        operation: "persona_grounded_answer",
        providerSurfaceId: providerSurface.id,
        promptTemplateId: providerSurface.promptTemplateId,
        jsonSchemaId: providerSurface.jsonSchemaId,
        schemaName: providerSurface.schemaName,
        policyVersion,
        provider: "responses_api",
        model: providerConfig.profile.model,
        status: "failed",
        input: providerRequest,
        error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) }
      });
      throw error;
    }
    let providerOutput: ReturnType<typeof parsePersonaGroundedAnswerOutput>;
    try {
      providerOutput = parsePersonaGroundedAnswerOutput(providerResult.outputText);
    } catch (error) {
      await localTraceWriter.writeModelCall({
        timestamp: generatedAt,
        traceId: `trace_answer-${providerResult.requestId}`,
        workspaceId,
        operation: "persona_grounded_answer",
        providerSurfaceId: providerSurface.id,
        promptTemplateId: providerSurface.promptTemplateId,
        jsonSchemaId: providerSurface.jsonSchemaId,
        schemaName: providerSurface.schemaName,
        policyVersion,
        provider: "responses_api",
        model: providerConfig.profile.model,
        requestId: providerResult.requestId,
        providerResponseId: providerResult.responseId,
        ...(typeof providerResult.latencyMs === "number" ? { latencyMs: providerResult.latencyMs } : {}),
        ...(typeof providerResult.tokenCost === "number" ? { tokenUsage: { totalTokens: providerResult.tokenCost } } : {}),
        status: "rejected",
        input: providerResult.requestBody,
        output: providerResult.rawResponse,
        error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) }
      });
      throw error;
    }
    const finalRecords = buildPersonaAnswerRecords({
      personaDocument,
      question: parsed.data.question,
      answer: providerOutput.answer,
      requestedMode: initialRecords.answer.mode,
      retrieval,
      policyVersion,
      generatedAt
    });
    const providerTrace = buildPersonaAnswerProviderTrace({
      workspaceId: c.req.param("workspaceId"),
      providerTraceId: `trace_answer-${providerResult.requestId}`,
      response: providerResult,
      createdAt: generatedAt
    });
    await localTraceWriter.writeModelCall({
      timestamp: generatedAt,
      traceId: providerTrace.id,
      workspaceId,
      operation: "persona_grounded_answer",
      providerSurfaceId: providerSurface.id,
      promptTemplateId: providerSurface.promptTemplateId,
      jsonSchemaId: providerSurface.jsonSchemaId,
      schemaName: providerSurface.schemaName,
      policyVersion,
      provider: "responses_api",
      model: providerConfig.profile.model,
      requestId: providerResult.requestId,
      providerResponseId: providerResult.responseId,
      ...(typeof providerResult.latencyMs === "number" ? { latencyMs: providerResult.latencyMs } : {}),
      ...(typeof providerResult.tokenCost === "number" ? { tokenUsage: { totalTokens: providerResult.tokenCost } } : {}),
      status: "succeeded",
      input: providerResult.requestBody,
      output: providerResult.rawResponse
    });

    return c.json(
      personaAnswerResponseSchema.parse({
        data: {
          answer: finalRecords.answer,
          trace: finalRecords.trace,
          providerTrace
        }
      })
    );
  });
}

function personaDocumentUnavailable(c: Context, message: string) {
  return c.json(
    apiErrorResponseSchema.parse({
      error: {
        code: "persona_document_not_found",
        message,
        recoverability: "revise_input",
        details: []
      }
    }),
    404
  );
}

function providerUnavailable(c: Context, reason: string) {
  return c.json(
    apiErrorResponseSchema.parse({
      error: {
        code: "provider_failed",
        message: `Provider unavailable: ${reason}`,
        recoverability: "retry_after_policy_fix",
        details: []
      }
    }),
    503
  );
}
