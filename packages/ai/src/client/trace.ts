// Trace hook contract for observing shared Ark Responses client calls without owning any storage.

export interface ArkCallTraceEvent {
  endpointPath: string;
  modelRef: string;
  durationMs: number;
  status: "succeeded" | "failed";
  httpStatus?: number;
  providerStatus?: string;
  providerResponseId: string | null;
  requestBody: Record<string, unknown>;
  responseBody?: Record<string, unknown>;
  error?: { name: string; message: string };
  traceContext?: Record<string, unknown>;
}

export type ArkCallTraceHook = (event: ArkCallTraceEvent) => Promise<void>;
