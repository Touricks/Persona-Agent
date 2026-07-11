// 087-A model-call trace hook: maps shared AI client trace events into ArtifactStore blobs + DB reference
// rows, attributed to a Persona Chat turn via the AsyncLocalStorage call-context. Best-effort throughout —
// any store/db failure only warns and never affects reply generation; a call outside the chat context is
// skipped entirely so non-chat provider calls (profile-build) never land in the chat reference table.
import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import type { ArkCallTraceEvent, ArkCallTraceHook } from "@persona-memory/ai/client";
import type { PersonaChatModelCallRepository } from "@persona-memory/db";
import { buildPersonaChatModelCallArtifactKey, type PersonaChatModelCallKind } from "@persona-memory/contracts";
import type { ArtifactStore } from "@persona-memory/object-store";
import { getProviderCallContext } from "./provider-call-context";
import { redactSecrets } from "./redact-secrets";

// PERSONA_PROVIDER_TRACE gate: off (prod default, no rows) | meta_only (reference rows only) |
// full (reference rows + ArtifactStore payload objects; dev default).
export type ProviderModelCallTraceMode = "off" | "meta_only" | "full";

export interface ProviderModelCallTraceHookDeps {
  repository: PersonaChatModelCallRepository;
  mode: ProviderModelCallTraceMode;
  // Required only for "full" mode; when absent (or a put fails) the hook degrades to reference-row-only.
  artifactStore?: ArtifactStore;
  // Injection seams for deterministic tests.
  newId?: () => string;
  now?: () => Date;
}

const finalReplySurfaceId = "persona.reply.generate.v1";
const maxPayloadBytes = 512 * 1024;
const truncationMarker = { truncated: true, note: "payload exceeded 512KB; request.input and response omitted" } as const;

// Loads the provider model-call trace gate; invalid values fail fast like the sibling runtime switches.
export function loadProviderModelCallTraceMode(
  env: Record<string, string | undefined> = process.env
): ProviderModelCallTraceMode {
  const raw = env.PERSONA_PROVIDER_TRACE?.trim().toLowerCase();
  if (raw === undefined || raw.length === 0 || raw === "off") {
    return "off";
  }
  if (raw === "meta_only" || raw === "full") {
    return raw;
  }

  throw new Error(`Invalid PERSONA_PROVIDER_TRACE '${env.PERSONA_PROVIDER_TRACE}'. Expected off | meta_only | full.`);
}

// Creates the best-effort model-call trace hook for the shared Ark Responses client onCall seam.
export function createProviderModelCallTraceHook(deps: ProviderModelCallTraceHookDeps): ArkCallTraceHook {
  const newId = deps.newId ?? (() => `mcref_${randomUUID()}`);
  const now = deps.now ?? (() => new Date());

  return async (event: ArkCallTraceEvent): Promise<void> => {
    if (deps.mode === "off") {
      return;
    }
    const context = getProviderCallContext();
    if (context === undefined) {
      return;
    }

    try {
      const seq = context.nextSeq();
      // Allocate the reference row id up front so it can be folded into the artifact key (retry-safe
      // uniqueness) and reused as the row id, keeping the put'd object and its ref row in lockstep.
      const id = newId();
      const callKind: PersonaChatModelCallKind =
        event.traceContext?.providerSurfaceId === finalReplySurfaceId ? "final_reply" : "retrieval_loop";
      const reasoningEffort = extractReasoningEffort(event.requestBody);
      const thinkingType = extractThinkingType(event.requestBody);
      const tokenUsage = extractTokenUsage(event.responseBody);
      const promptTemplateId = extractContextString(event.traceContext, "promptTemplateId");
      const policyVersion = extractContextString(event.traceContext, "policyVersion");
      const errorMessage = event.error?.message;

      let artifactUri: string | undefined;
      let payloadSha256: string | undefined;
      let payloadBytes: number | undefined;
      let truncated = false;

      // Write序: put the object first; only decorate the reference row with artifact fields on success.
      // A failed put degrades to a reference-row-only write (artifactUri stays empty -> read path shows
      // payload_missing) so the reply path is never blocked by the object store.
      if (deps.mode === "full" && deps.artifactStore !== undefined) {
        const built = buildPayloadBody(event, callKind, now());
        const key = buildPersonaChatModelCallArtifactKey({
          workspaceId: context.workspaceId,
          sessionId: context.sessionId,
          userMessageId: context.userMessageId,
          callSeq: seq,
          callKind,
          callId: id
        });
        try {
          const reference = await deps.artifactStore.put({ key, body: built.body, contentType: "application/json" });
          artifactUri = reference.storageUri;
          payloadSha256 = reference.sha256;
          payloadBytes = reference.byteLength;
          truncated = built.truncated;
        } catch (putError) {
          console.warn("[provider-model-call-trace] artifact put failed; writing reference row only", putError);
        }
      }

      await deps.repository.insertModelCallRef({
        id,
        workspaceId: context.workspaceId,
        sessionId: context.sessionId,
        userMessageId: context.userMessageId,
        callSeq: seq,
        callKind,
        modelRef: event.modelRef,
        status: event.status,
        ...(event.httpStatus === undefined ? {} : { httpStatus: event.httpStatus }),
        latencyMs: event.durationMs,
        ...(tokenUsage === undefined ? {} : { tokenUsage }),
        ...(promptTemplateId === undefined ? {} : { promptTemplateId }),
        ...(policyVersion === undefined ? {} : { policyVersion }),
        ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
        ...(thinkingType === undefined ? {} : { thinkingType }),
        ...(artifactUri === undefined ? {} : { artifactUri }),
        ...(payloadSha256 === undefined ? {} : { payloadSha256 }),
        ...(payloadBytes === undefined ? {} : { payloadBytes }),
        truncated,
        ...(errorMessage === undefined ? {} : { errorMessage })
      });
    } catch (error) {
      console.warn("[provider-model-call-trace] hook failed; reply generation unaffected", error);
    }
  };
}

// Serializes the redacted {request, response?, error?, meta} payload, truncating input/response over 512KB.
function buildPayloadBody(event: ArkCallTraceEvent, callKind: PersonaChatModelCallKind, completedAt: Date): { body: string; truncated: boolean } {
  const meta: Record<string, unknown> = {
    modelRef: event.modelRef,
    endpointPath: event.endpointPath,
    durationMs: event.durationMs,
    status: event.status,
    callKind,
    completedAt: completedAt.toISOString(),
    ...(event.httpStatus === undefined ? {} : { httpStatus: event.httpStatus }),
    // ark debug passthrough: providerStatus + providerResponseId ride straight from the trace event so the
    // Console payload view can show the endpoint's own status/response id without an extra provider round-trip.
    ...(event.providerStatus === undefined ? {} : { providerStatus: event.providerStatus }),
    ...(event.providerResponseId === null ? {} : { providerResponseId: event.providerResponseId }),
    ...(event.traceContext === undefined ? {} : { traceContext: event.traceContext })
  };
  const payload: Record<string, unknown> = {
    request: redactSecrets(event.requestBody),
    ...(event.responseBody === undefined ? {} : { response: redactSecrets(event.responseBody) }),
    ...(event.error === undefined ? {} : { error: event.error }),
    meta
  };

  let serialized = JSON.stringify(payload);
  let truncated = false;
  if (Buffer.byteLength(serialized, "utf8") > maxPayloadBytes) {
    if (isRecord(payload.request)) {
      payload.request.input = truncationMarker;
    }
    if ("response" in payload) {
      payload.response = truncationMarker;
    }
    truncated = true;
    serialized = JSON.stringify(payload);
  }

  return { body: serialized, truncated };
}

// Reads reasoning.effort from the request body (final reply); absent on the thinking-only loop request.
function extractReasoningEffort(requestBody: Record<string, unknown>): string | undefined {
  const reasoning = requestBody.reasoning;
  if (isRecord(reasoning) && typeof reasoning.effort === "string") {
    return reasoning.effort;
  }
  return undefined;
}

// Reads thinking.type from the request body (loop); absent on the reasoning-only final reply request.
function extractThinkingType(requestBody: Record<string, unknown>): string | undefined {
  const thinking = requestBody.thinking;
  if (isRecord(thinking) && typeof thinking.type === "string") {
    return thinking.type;
  }
  return undefined;
}

// Reads the provider usage record from the response body when present.
function extractTokenUsage(responseBody: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (responseBody === undefined) {
    return undefined;
  }
  const usage = responseBody.usage;
  return isRecord(usage) ? usage : undefined;
}

// Reads a string field from the trace context passthrough (prompt/policy metadata).
function extractContextString(traceContext: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = traceContext?.[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

// Narrows unknown values to plain records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
