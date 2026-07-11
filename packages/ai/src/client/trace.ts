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

// Composes several best-effort trace hooks into one so a single ArkResponsesClient onCall seam can fan an
// event out to multiple observers (e.g. the worker's local JSONL trace + the 087-A model-call recorder).
// Each hook runs in order and is isolated: one hook throwing never skips the others and never surfaces to
// the caller, matching the client's own best-effort emitTrace contract. A single hook passes through
// unchanged (identity), keeping the historical one-hook wiring byte-identical.
export function composeArkCallHooks(hooks: readonly ArkCallTraceHook[]): ArkCallTraceHook {
  const active = hooks.filter((hook): hook is ArkCallTraceHook => hook !== undefined);
  if (active.length === 1) {
    return active[0] as ArkCallTraceHook;
  }

  return async (event: ArkCallTraceEvent): Promise<void> => {
    for (const hook of active) {
      try {
        await hook(event);
      } catch {
        // Best-effort: an observer failure must not block the remaining hooks or the provider call.
      }
    }
  };
}
