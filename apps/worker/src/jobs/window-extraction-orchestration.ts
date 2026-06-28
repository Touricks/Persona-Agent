import {
  observationValidationJobPayloadSchema,
  windowExtractionOrchestrationJobPayloadSchema,
  type AnalysisLens,
  type CanonicalTimelineMessage,
  type EvidenceWindow,
  type ObservationValidationJobPayload,
  type PersonaDomain,
  type WindowExtractionOrchestrationJobPayload
} from "@persona-agent/contracts";
import {
  buildProviderTraceRecord,
  buildWindowExtractionRequest,
  safeParseWindowExtractionOutput,
  ResponsesProviderError,
  type ProviderTraceRecord,
  type ResponsesJsonRequest,
  type ResponsesJsonResult,
  type ResponsesProviderClient
} from "@persona-agent/ai";
import type { DatabaseRuntime, EvidenceRepository, ImportRepository } from "@persona-agent/db";
import type { CanonicalTimelineMessageRow, EvidenceWindowRow } from "@persona-agent/db";
import type { LocalTraceWriter } from "@persona-agent/local-trace";
import { getWindowExtractionSurface } from "@persona-agent/provider-surface";

const allDomains: PersonaDomain[] = ["core", "dialogue", "decision", "relationship", "topic"];

export interface WindowExtractionOrchestrationDependencies {
  loadEvidenceWindows(payload: WindowExtractionOrchestrationJobPayload): Promise<EvidenceWindow[]>;
  loadTimelineMessages(payload: WindowExtractionOrchestrationJobPayload): Promise<CanonicalTimelineMessage[]>;
  loadAnalysisLens?(payload: WindowExtractionOrchestrationJobPayload): Promise<AnalysisLens>;
  createProviderResponse(request: ResponsesJsonRequest): Promise<ResponsesJsonResult>;
  saveProviderTrace(trace: ProviderTraceRecord): Promise<unknown>;
  saveParsedOutput(output: {
    domain: PersonaDomain;
    windowId: string;
    targetPersonId: string;
    parsedOutput: unknown;
  }): Promise<unknown>;
  enqueueObservationValidation?(payload: ObservationValidationJobPayload): Promise<unknown>;
  localTraceWriter?: LocalTraceWriter;
  providerModel?: string;
  now(): string;
}

export interface WindowExtractionOrchestrationResult {
  providerTraceIds: string[];
  parsedOutputCount: number;
}

export async function runWindowExtractionOrchestrationJob(
  payload: unknown,
  dependencies: WindowExtractionOrchestrationDependencies
): Promise<WindowExtractionOrchestrationResult> {
  const parsedPayload = windowExtractionOrchestrationJobPayloadSchema.parse(payload);
  const windows = await dependencies.loadEvidenceWindows(parsedPayload);
  const timeline = await dependencies.loadTimelineMessages(parsedPayload);
  const analysisLens = dependencies.loadAnalysisLens
    ? await dependencies.loadAnalysisLens(parsedPayload)
    : defaultAnalysisLens(parsedPayload);
  const domains = parsedPayload.domains ?? allDomains;
  const providerTraceIds: string[] = [];
  let parsedOutputCount = 0;

  for (const window of windows.filter((item) => parsedPayload.windowIds.includes(item.id))) {
      for (const targetPersonId of parsedPayload.targetPersonIds) {
      for (const domain of domains) {
	        const surface = getWindowExtractionSurface(domain);
	        const request = buildWindowExtractionRequest({
	          domain,
	          schemaName: `${domain}_window_output_v1`,
	          evidenceWindow: window,
	          timelineMessages: timeline,
	          analysisLens,
	          targetPersonId,
	          schemaVersion: parsedPayload.schemaVersion ?? `${domain}_window_output_v1`,
	          policyVersion: parsedPayload.policyVersion ?? "provider_policy_v1",
	          correlationId: parsedPayload.correlationId ?? `req_${window.id}_${domain}`
	        });
	        let providerResponse: ResponsesJsonResult;
	        try {
	          providerResponse = await dependencies.createProviderResponse(request);
	        } catch (error) {
            const createdAt = dependencies.now();
	          const failedTrace = buildProviderTraceRecord({
	            workspaceId: parsedPayload.workspaceId,
	            providerTraceId: `trace_${parsedPayload.correlationId ?? `req_${window.id}_${domain}`}`,
	            provider: "responses_api",
	            model: dependencies.providerModel ?? "configured_endpoint",
	            requestId: parsedPayload.correlationId ?? `req_${window.id}_${domain}`,
	            domain,
	            schemaVersion: request.schemaName,
	            policyVersion: parsedPayload.policyVersion ?? "provider_policy_v1",
	            evidenceWindowId: window.id,
	            requestBody: request,
	            rawOutput: null,
	            validationStatus: "validation_failed",
	            traceStatus: "failed",
	            parseStatus: "provider_failed",
	            rawOutputAuditStatus: "error_only",
	            redactedError: providerFailureState(error),
	            retryCount: 1,
	            createdAt
	          });
	          await dependencies.saveProviderTrace(failedTrace);
            await dependencies.localTraceWriter?.writeModelCall({
              timestamp: createdAt,
              traceId: failedTrace.id,
              workspaceId: parsedPayload.workspaceId,
              ...(parsedPayload.correlationId ? { correlationId: parsedPayload.correlationId } : {}),
              operation: "window_extraction",
              providerSurfaceId: surface.id,
              promptTemplateId: surface.promptTemplateId,
              jsonSchemaId: surface.jsonSchemaId,
              schemaName: surface.schemaName,
              policyVersion: parsedPayload.policyVersion ?? surface.policyVersion,
              provider: "responses_api",
              model: dependencies.providerModel ?? "configured_endpoint",
              requestId: failedTrace.requestId,
              status: "failed",
              input: request,
              error: failedTrace.redactedError
            });
	          throw error;
	        }

	        const parseResult = safeParseWindowExtractionOutput({
	          domain,
	          outputText: providerResponse.outputText,
	          allowedMessageIds: window.messageIds
	        });
	        const providerTrace = buildProviderTraceRecord({
	          workspaceId: parsedPayload.workspaceId,
	          providerTraceId: `trace_${providerResponse.requestId}`,
	          provider: "responses_api",
	          model: "configured_endpoint",
	          requestId: providerResponse.requestId,
	          providerResponseId: providerResponse.responseId,
	          domain,
	          schemaVersion: request.schemaName,
	          policyVersion: parsedPayload.policyVersion ?? "provider_policy_v1",
	          evidenceWindowId: window.id,
	          requestBody: providerResponse.requestBody,
	          rawOutput: providerResponse.rawResponse,
	          validationStatus: parseResult.ok ? "schema_valid" : "schema_invalid",
	          traceStatus: parseResult.ok ? "parsed" : "rejected",
	          parseStatus: parseResult.ok ? "schema_valid" : "parse_rejected",
	          rawOutputAuditStatus: parseResult.ok ? "raw_stored" : "raw_rejected",
	          ...(parseResult.ok
	            ? {}
	            : {
	                redactedError: {
	                  code: "provider_contract_invalid",
	                  message: parseResult.errorMessage,
	                  recoverability: "none"
	                } as const
	              }),
	          ...(typeof providerResponse.tokenCost === "number" ? { tokenCost: providerResponse.tokenCost } : {}),
	          ...(typeof providerResponse.latencyMs === "number" ? { latencyMs: providerResponse.latencyMs } : {}),
	          createdAt: dependencies.now()
	        });

	        await dependencies.saveProviderTrace(providerTrace);
          await dependencies.localTraceWriter?.writeModelCall({
            timestamp: providerTrace.createdAt,
            traceId: providerTrace.id,
            workspaceId: parsedPayload.workspaceId,
            ...(parsedPayload.correlationId ? { correlationId: parsedPayload.correlationId } : {}),
            operation: "window_extraction",
            providerSurfaceId: surface.id,
            promptTemplateId: surface.promptTemplateId,
            jsonSchemaId: surface.jsonSchemaId,
            schemaName: surface.schemaName,
            policyVersion: parsedPayload.policyVersion ?? surface.policyVersion,
            provider: "responses_api",
            model: dependencies.providerModel ?? "configured_endpoint",
            requestId: providerResponse.requestId,
            providerResponseId: providerResponse.responseId,
            ...(typeof providerResponse.latencyMs === "number" ? { latencyMs: providerResponse.latencyMs } : {}),
            ...(typeof providerResponse.tokenCost === "number" ? { tokenUsage: { totalTokens: providerResponse.tokenCost } } : {}),
            status: parseResult.ok ? "succeeded" : "rejected",
            input: providerResponse.requestBody,
            output: providerResponse.rawResponse,
            ...(parseResult.ok ? {} : { error: providerTrace.redactedError })
          });
	        providerTraceIds.push(providerTrace.id);
	        if (!parseResult.ok) {
	          continue;
	        }
	        await dependencies.saveParsedOutput({
	          domain,
	          windowId: window.id,
	          targetPersonId,
	          parsedOutput: parseResult.parsedOutput
	        });
	        if (dependencies.enqueueObservationValidation) {
	          await dependencies.enqueueObservationValidation(
	            observationValidationJobPayloadSchema.parse({
	              workspaceId: parsedPayload.workspaceId,
	              providerTraceId: providerTrace.id,
	              windowId: window.id,
	              personId: targetPersonId,
	              domain,
	              schemaVersion: parsedPayload.schemaVersion ?? `${domain}_window_output_v1`,
	              policyVersion: parsedPayload.policyVersion ?? "provider_policy_v1",
	              ...(parsedPayload.correlationId ? { correlationId: parsedPayload.correlationId } : {})
	            })
	          );
	        }
	        parsedOutputCount += 1;
	      }
	    }
	  }

	  return { providerTraceIds, parsedOutputCount };
	}

export function createWindowExtractionOrchestrationHandler(dependencies: WindowExtractionOrchestrationDependencies) {
  return async (payload: unknown): Promise<void> => {
    await runWindowExtractionOrchestrationJob(payload, dependencies);
  };
}

export function createWindowExtractionRepositoryDependencies(input: {
  database: DatabaseRuntime;
  evidenceRepository: EvidenceRepository;
  importRepository: ImportRepository;
  queueRegistry: {
    enqueue(queueName: "observation-validation", payload: ObservationValidationJobPayload): Promise<unknown>;
  };
  providerClient: ResponsesProviderClient;
  providerModel: string;
  localTraceWriter?: LocalTraceWriter;
  now: () => string;
}): WindowExtractionOrchestrationDependencies {
  return {
    async loadEvidenceWindows(payload) {
      const rows = await input.evidenceRepository.getEvidenceWindowsByIds(payload.workspaceId, payload.windowIds);
      return rows.map(evidenceWindowRowToContract);
    },
    async loadTimelineMessages(payload) {
      const rows = await input.importRepository.listTimelineMessages(payload.workspaceId, payload.sourceDocumentId);
      return rows.map(timelineRowToContract);
    },
    async loadAnalysisLens(payload) {
      return loadAnalysisLens(input.database, payload.workspaceId, payload.analysisLensId);
    },
    createProviderResponse(request) {
      return input.providerClient.createJsonResponse(request);
    },
    ...(input.localTraceWriter ? { localTraceWriter: input.localTraceWriter } : {}),
    providerModel: input.providerModel,
    async saveProviderTrace(trace) {
      await input.evidenceRepository.saveProviderTrace({
        id: trace.id,
        workspaceId: trace.workspaceId,
        provider: trace.provider,
        model: input.providerModel,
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
    },
    async saveParsedOutput() {
      return undefined;
    },
    enqueueObservationValidation(payload) {
      return input.queueRegistry.enqueue("observation-validation", payload);
    },
    now: input.now
  };
}

function evidenceWindowRowToContract(row: EvidenceWindowRow): EvidenceWindow {
  return {
    id: row.id as EvidenceWindow["id"],
    workspaceId: row.workspaceId as EvidenceWindow["workspaceId"],
    sourceDocumentId: row.sourceDocumentId as EvidenceWindow["sourceDocumentId"],
    messageIds: row.messageIds as EvidenceWindow["messageIds"],
    policyVersion: row.policyVersion,
    participantPersonIds: row.participantPersonIds as EvidenceWindow["participantPersonIds"],
    unresolvedSpeakerLabels: row.unresolvedSpeakerLabels as string[],
    startTimestamp: row.startTimestamp.toISOString(),
    endTimestamp: row.endTimestamp.toISOString(),
    buildReason: row.buildReason as EvidenceWindow["buildReason"],
    ...(row.overlapGroupId ? { overlapGroupId: row.overlapGroupId } : {}),
    createdAt: row.createdAt.toISOString()
  };
}

function timelineRowToContract(row: CanonicalTimelineMessageRow): CanonicalTimelineMessage {
  return {
    id: row.id as CanonicalTimelineMessage["id"],
    sourceDocumentId: row.sourceDocumentId as CanonicalTimelineMessage["sourceDocumentId"],
    sourceMessageId: row.sourceMessageId,
    orderIndex: row.orderIndex,
    timestamp: row.timestamp.toISOString(),
    sourceSpeakerLabel: row.sourceSpeakerLabel,
    text: row.text,
    replyTo: row.replyTo as string[],
    sourceSpan: row.sourceSpan as CanonicalTimelineMessage["sourceSpan"],
    ...(row.parserQuality ? { parserQuality: row.parserQuality as CanonicalTimelineMessage["parserQuality"] } : {}),
    ...(row.threadId ? { threadId: row.threadId } : {}),
    messageType: row.messageType as CanonicalTimelineMessage["messageType"]
  };
}

async function loadAnalysisLens(database: DatabaseRuntime, workspaceId: string, analysisLensId: string): Promise<AnalysisLens> {
  const result = await database.pool.query(
    `
      select *
      from analysis_lenses
      where workspace_id = $1 and id = $2
    `,
    [workspaceId, analysisLensId]
  );
  const row = result.rows[0] as
    | {
        id: string;
        workspace_id: string;
        name: string;
        purpose: AnalysisLens["purpose"];
        perspective_person_id: string | null;
        target_person_ids: string[];
        context_person_ids: string[];
        excluded_person_ids: string[];
        created_at: Date;
        updated_at: Date;
      }
    | undefined;
  if (!row) {
    throw new Error(`Analysis lens ${analysisLensId} was not found.`);
  }
  return {
    id: row.id as AnalysisLens["id"],
    workspaceId: row.workspace_id as AnalysisLens["workspaceId"],
    name: row.name,
    purpose: row.purpose,
    ...(row.perspective_person_id ? { perspectivePersonId: row.perspective_person_id as AnalysisLens["perspectivePersonId"] } : {}),
    targetPersonIds: row.target_person_ids as AnalysisLens["targetPersonIds"],
    contextPersonIds: row.context_person_ids as AnalysisLens["contextPersonIds"],
    excludedPersonIds: row.excluded_person_ids as AnalysisLens["excludedPersonIds"],
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}

function defaultAnalysisLens(payload: WindowExtractionOrchestrationJobPayload): AnalysisLens {
  return {
    id: payload.analysisLensId,
    workspaceId: payload.workspaceId,
    name: "Queue extraction lens",
    purpose: "learn_self",
    perspectivePersonId: payload.targetPersonIds[0],
    targetPersonIds: payload.targetPersonIds,
    contextPersonIds: [],
    excludedPersonIds: [],
    createdAt: "2026-06-27T00:00:00.000Z",
    updatedAt: "2026-06-27T00:00:00.000Z"
  };
}

function providerFailureState(error: unknown) {
  if (error instanceof ResponsesProviderError) {
    return {
      code: error.code as "provider_unavailable" | "provider_timeout" | "provider_unauthorized" | "provider_contract_invalid",
      message: error.message,
      recoverability: error.recoverability
    };
  }
  return {
    code: "provider_unavailable" as const,
    message: error instanceof Error ? error.message : String(error),
    recoverability: "retry" as const
  };
}
