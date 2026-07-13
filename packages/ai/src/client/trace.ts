// Trace hook contract for observing shared Ark Responses client calls without owning any storage.
import { createHash } from "node:crypto";
import type { ProviderPromptTemplateEntry } from "../types";

// Immutable prompt identity forwarded with every workspace-owned model call. The hash deliberately
// covers the resolved prompt content (not the mutable registry selector), so AI_PROMPT_OVERRIDES
// produces the identity of the prompt that actually became effective for the call.
export interface ArkPromptTraceIdentity {
  providerSurfaceId: string;
  promptTemplateId: string;
  promptVersion: string;
  contentHash: string;
  experimentArm: string;
  promptContractId: string;
  supplyLayoutId: string;
  responseSchemaId: string;
  policyVersion: string;
}

// Creates a stable SHA-256 identity for an already-resolved provider prompt. Supply and response
// contract identifiers are independent of promptVersion so a later lineage reset cannot silently
// change runtime behaviour by renaming a version string.
export function createArkPromptTraceIdentity(input: {
  prompt: ProviderPromptTemplateEntry;
  providerSurfaceId: string;
  promptContractId: string;
  supplyLayoutId: string;
  responseSchemaId: string;
  effectivePromptContent?: string;
  experimentArm?: string;
}): ArkPromptTraceIdentity {
  const effectivePromptContent = input.effectivePromptContent ?? `${input.prompt.systemPrompt}\n\n${input.prompt.taskPrompt}`;
  return {
    providerSurfaceId: input.providerSurfaceId,
    promptTemplateId: input.prompt.promptTemplateId,
    promptVersion: input.prompt.promptVersion,
    contentHash: `sha256:${createHash("sha256").update(effectivePromptContent, "utf8").digest("hex")}`,
    experimentArm: input.experimentArm ?? "baseline",
    promptContractId: input.promptContractId,
    supplyLayoutId: input.supplyLayoutId,
    responseSchemaId: input.responseSchemaId,
    policyVersion: input.prompt.policyVersion
  };
}

export interface ArkCallTraceEvent {
  endpointPath: string;
  modelRef: string;
  // `startedAt` is captured immediately before the actual fetch dispatch. `completedAt` is captured
  // for every terminal transport path before its hook is emitted; durationMs is exactly their delta.
  startedAt: string;
  completedAt: string;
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
