import {
  windowExtractionOrchestrationJobPayloadSchema,
  type CanonicalTimelineMessage,
  type EvidenceWindow,
  type PersonaDomain,
  type WindowExtractionOrchestrationJobPayload
} from "@persona-agent/contracts";
import {
  buildProviderTraceRecord,
  buildWindowExtractionRequest,
  parseWindowExtractionOutput,
  type ProviderTraceRecord,
  type ResponsesJsonRequest,
  type ResponsesJsonResult
} from "@persona-agent/ai";

const allDomains: PersonaDomain[] = ["core", "dialogue", "decision", "relationship", "topic"];

export interface WindowExtractionOrchestrationDependencies {
  loadEvidenceWindows(payload: WindowExtractionOrchestrationJobPayload): Promise<EvidenceWindow[]>;
  loadTimelineMessages(payload: WindowExtractionOrchestrationJobPayload): Promise<CanonicalTimelineMessage[]>;
  createProviderResponse(request: ResponsesJsonRequest): Promise<ResponsesJsonResult>;
  saveProviderTrace(trace: ProviderTraceRecord): Promise<unknown>;
  saveParsedOutput(output: {
    domain: PersonaDomain;
    windowId: string;
    targetPersonId: string;
    parsedOutput: unknown;
  }): Promise<unknown>;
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
  const domains = parsedPayload.domains ?? allDomains;
  const providerTraceIds: string[] = [];
  let parsedOutputCount = 0;

  for (const window of windows.filter((item) => parsedPayload.windowIds.includes(item.id))) {
    for (const targetPersonId of parsedPayload.targetPersonIds) {
      for (const domain of domains) {
        const request = buildWindowExtractionRequest({
          domain,
          schemaName: `${domain}_window_output_v1`,
          evidenceWindow: window,
          timelineMessages: timeline,
          targetPersonId
        });
        const providerResponse = await dependencies.createProviderResponse(request);
        const parsedOutput = parseWindowExtractionOutput({ domain, outputText: providerResponse.outputText });
        const providerTrace = buildProviderTraceRecord({
          workspaceId: parsedPayload.workspaceId,
          providerTraceId: `trace_${providerResponse.requestId}`,
          provider: "responses_api",
          model: "configured_endpoint",
          requestId: providerResponse.requestId,
          domain,
          schemaVersion: request.schemaName,
          evidenceWindowId: window.id,
          requestBody: providerResponse.requestBody,
          rawOutput: providerResponse.rawResponse,
          validationStatus: "schema_valid",
          ...(typeof providerResponse.tokenCost === "number" ? { tokenCost: providerResponse.tokenCost } : {}),
          createdAt: dependencies.now()
        });

        await dependencies.saveProviderTrace(providerTrace);
        await dependencies.saveParsedOutput({
          domain,
          windowId: window.id,
          targetPersonId,
          parsedOutput
        });
        providerTraceIds.push(providerTrace.id);
        parsedOutputCount += 1;
      }
    }
  }

  return { providerTraceIds, parsedOutputCount };
}
