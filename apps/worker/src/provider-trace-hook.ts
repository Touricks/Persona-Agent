// Maps shared AI client trace events into the worker's local JSONL model-call trace.
import type { ArkCallTraceEvent, ArkCallTraceHook } from "@persona-memory/ai/client";
import { appendLocalModelCallTrace, type LocalModelCallTraceConfig } from "./local-model-call-trace";

// Creates a best-effort trace hook that forwards client call events to the local JSONL writer.
export function createLocalTraceArkCallHook(config: LocalModelCallTraceConfig): ArkCallTraceHook {
  return async (event: ArkCallTraceEvent): Promise<void> => {
    const context = event.traceContext ?? {};
    try {
      await appendLocalModelCallTrace(config, {
        completedAt: new Date().toISOString(),
        durationMs: event.durationMs,
        endpointPath: event.endpointPath,
        ...(event.error === undefined ? {} : { error: event.error }),
        ...(event.httpStatus === undefined ? {} : { httpStatus: event.httpStatus }),
        ...(typeof context.inputSchemaId === "string" ? { inputSchemaId: context.inputSchemaId } : {}),
        ...(typeof context.jsonSchemaId === "string" ? { jsonSchemaId: context.jsonSchemaId } : {}),
        modelRef: event.modelRef,
        ...(typeof context.policyVersion === "string" ? { policyVersion: context.policyVersion } : {}),
        ...(typeof context.promptTemplateId === "string" ? { promptTemplateId: context.promptTemplateId } : {}),
        providerResponseId: event.providerResponseId,
        ...(event.providerStatus === undefined ? {} : { providerStatus: event.providerStatus }),
        ...(typeof context.providerSurfaceId === "string" ? { providerSurfaceId: context.providerSurfaceId } : {}),
        request: event.requestBody,
        ...(event.responseBody === undefined ? {} : { response: event.responseBody }),
        status: event.status,
        traceKind: "external_model_call"
      });
    } catch {
      return;
    }
  };
}
