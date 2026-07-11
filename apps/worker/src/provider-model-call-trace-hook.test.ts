// 087-A: provider model-call trace hook tests. The hook maps shared AI client trace events into
// ArtifactStore payload objects + Postgres reference rows, attributed via the AsyncLocalStorage context.
// It is best-effort throughout: no context => skip; store/db failures degrade or swallow; it never throws.
import { Buffer } from "node:buffer";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ArkCallTraceEvent } from "@persona-memory/ai/client";
import type { InsertModelCallRefInput, PersonaChatModelCallRepository } from "@persona-memory/db";
import type { ArtifactReference, ArtifactStore, PutArtifactInput } from "@persona-memory/object-store";
import { runWithProviderCallContext } from "./provider-call-context";
import {
  createProviderModelCallTraceHook,
  loadProviderModelCallTraceMode,
  type ProviderModelCallTraceMode
} from "./provider-model-call-trace-hook";

const attribution = { workspaceId: "ws_1", sessionId: "sess_1", userMessageId: "msg_1" };

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// Collects inserted reference rows without a database.
function fakeRepository(overrides: { onInsert?: (input: InsertModelCallRefInput) => Promise<void> } = {}): {
  repository: PersonaChatModelCallRepository;
  inserts: InsertModelCallRefInput[];
} {
  const inserts: InsertModelCallRefInput[] = [];
  const repository = {
    async insertModelCallRef(input: InsertModelCallRefInput) {
      inserts.push(input);
      if (overrides.onInsert !== undefined) {
        await overrides.onInsert(input);
      }
    }
  } as unknown as PersonaChatModelCallRepository;
  return { repository, inserts };
}

// Captures put bodies and optionally fails, standing in for the ArtifactStore.
function fakeArtifactStore(overrides: { failPut?: boolean } = {}): { store: ArtifactStore; puts: PutArtifactInput[] } {
  const puts: PutArtifactInput[] = [];
  const store = {
    async put(input: PutArtifactInput): Promise<ArtifactReference> {
      puts.push(input);
      if (overrides.failPut === true) {
        throw new Error("simulated put failure");
      }
      const byteLength = Buffer.byteLength(typeof input.body === "string" ? input.body : Buffer.from(input.body), "utf8");
      return {
        storageUri: `artifact://local/${input.key}`,
        storageKey: input.key,
        contentType: input.contentType ?? "application/json",
        byteLength,
        sha256: "sha-test"
      };
    }
  } as unknown as ArtifactStore;
  return { store, puts };
}

// Builds a succeeded trace event with overridable fields.
function traceEvent(overrides: Partial<ArkCallTraceEvent> = {}): ArkCallTraceEvent {
  return {
    endpointPath: "/api/v3/responses",
    modelRef: "endpoint_test",
    durationMs: 42,
    status: "succeeded",
    httpStatus: 200,
    providerStatus: "completed",
    providerResponseId: "resp_abc",
    requestBody: { instructions: "hi", input: [], reasoning: { effort: "medium" } },
    responseBody: { id: "resp_abc", status: "completed", usage: { input_tokens: 5, output_tokens: 7 } },
    traceContext: { providerSurfaceId: "persona.reply.generate.v1", promptTemplateId: "prompt.x", policyVersion: "policy.x" },
    ...overrides
  };
}

test("loadProviderModelCallTraceMode parses the three gate values and rejects others", () => {
  expect(loadProviderModelCallTraceMode({})).toBe("off");
  expect(loadProviderModelCallTraceMode({ PERSONA_PROVIDER_TRACE: "" })).toBe("off");
  expect(loadProviderModelCallTraceMode({ PERSONA_PROVIDER_TRACE: "meta_only" })).toBe("meta_only");
  expect(loadProviderModelCallTraceMode({ PERSONA_PROVIDER_TRACE: "FULL" })).toBe("full");
  expect(() => loadProviderModelCallTraceMode({ PERSONA_PROVIDER_TRACE: "verbose" })).toThrow(/Invalid PERSONA_PROVIDER_TRACE/u);
});

test("skips entirely when no chat context wraps the call", async () => {
  const { repository, inserts } = fakeRepository();
  const { store, puts } = fakeArtifactStore();
  const hook = createProviderModelCallTraceHook({ repository, mode: "full", artifactStore: store });

  await hook(traceEvent());

  expect(inserts).toHaveLength(0);
  expect(puts).toHaveLength(0);
});

test("off mode returns before touching the context", async () => {
  const { repository, inserts } = fakeRepository();
  const hook = createProviderModelCallTraceHook({ repository, mode: "off" });

  await runWithProviderCallContext(attribution, async () => {
    await hook(traceEvent());
  });

  expect(inserts).toHaveLength(0);
});

test("meta_only writes a reference row and never puts an object", async () => {
  const { repository, inserts } = fakeRepository();
  const { store, puts } = fakeArtifactStore();
  const hook = createProviderModelCallTraceHook({ repository, mode: "meta_only", artifactStore: store });

  await runWithProviderCallContext(attribution, async () => {
    await hook(traceEvent());
  });

  expect(puts).toHaveLength(0);
  expect(inserts).toHaveLength(1);
  expect(inserts[0]).toMatchObject({
    ...attribution,
    callSeq: 1,
    callKind: "final_reply",
    modelRef: "endpoint_test",
    status: "succeeded",
    httpStatus: 200,
    latencyMs: 42,
    reasoningEffort: "medium",
    promptTemplateId: "prompt.x",
    policyVersion: "policy.x",
    truncated: false
  });
  expect(inserts[0]?.tokenUsage).toEqual({ input_tokens: 5, output_tokens: 7 });
  expect(inserts[0]?.artifactUri).toBeUndefined();
});

test("full mode puts the payload first then decorates the reference row with artifact fields", async () => {
  const { repository, inserts } = fakeRepository();
  const { store, puts } = fakeArtifactStore();
  // Deterministic id so the retry-safe artifact key (which now folds in the reference row id) is asserted.
  const hook = createProviderModelCallTraceHook({ repository, mode: "full", artifactStore: store, newId: () => "mcref_fixed" });

  await runWithProviderCallContext(attribution, async () => {
    await hook(traceEvent());
  });

  expect(puts).toHaveLength(1);
  // The key carries the reference row id as its final segment so a BullMQ retry never overwrites a prior
  // attempt's object under a colliding {seq}-{kind} key.
  expect(puts[0]?.key).toBe("model-calls/ws_1/sess_1/msg_1/1-final_reply-mcref_fixed.json");
  expect(inserts[0]?.id).toBe("mcref_fixed");
  expect(inserts[0]?.artifactUri).toBe("artifact://local/model-calls/ws_1/sess_1/msg_1/1-final_reply-mcref_fixed.json");
  expect(inserts[0]?.payloadSha256).toBe("sha-test");
  const payload = JSON.parse(String(puts[0]?.body)) as { meta: Record<string, unknown> };
  expect(payload.meta).toMatchObject({ providerStatus: "completed", providerResponseId: "resp_abc", callKind: "final_reply" });
});

test("full mode degrades to a reference-row-only write when the put fails", async () => {
  const { repository, inserts } = fakeRepository();
  const { store, puts } = fakeArtifactStore({ failPut: true });
  const hook = createProviderModelCallTraceHook({ repository, mode: "full", artifactStore: store });

  await runWithProviderCallContext(attribution, async () => {
    await hook(traceEvent());
  });

  expect(puts).toHaveLength(1);
  expect(inserts).toHaveLength(1);
  expect(inserts[0]?.artifactUri).toBeUndefined();
  expect(inserts[0]?.truncated).toBe(false);
});

test("never throws when the repository insert rejects", async () => {
  const { repository } = fakeRepository({ onInsert: async () => Promise.reject(new Error("db down")) });
  const hook = createProviderModelCallTraceHook({ repository, mode: "meta_only" });

  await expect(
    runWithProviderCallContext(attribution, async () => {
      await hook(traceEvent());
    })
  ).resolves.toBeUndefined();
});

test("callKind is retrieval_loop for non-final surfaces and seq increments across calls", async () => {
  const { repository, inserts } = fakeRepository();
  const hook = createProviderModelCallTraceHook({ repository, mode: "meta_only" });

  // A retrieval-loop event: reply_signals surface, thinking-disabled request, no responseBody.
  const retrievalEvent: ArkCallTraceEvent = {
    endpointPath: "/api/v3/responses",
    modelRef: "endpoint_test",
    durationMs: 10,
    status: "succeeded",
    httpStatus: 200,
    providerStatus: "in_progress",
    providerResponseId: "resp_loop",
    requestBody: { thinking: { type: "disabled" }, input: [] },
    traceContext: { providerSurfaceId: "persona.reply_signals.emit.v1" }
  };

  await runWithProviderCallContext(attribution, async () => {
    await hook(retrievalEvent);
    await hook(traceEvent());
  });

  expect(inserts.map((row) => row.callSeq)).toEqual([1, 2]);
  expect(inserts.map((row) => row.callKind)).toEqual(["retrieval_loop", "final_reply"]);
  expect(inserts[0]?.thinkingType).toBe("disabled");
  expect(inserts[0]?.reasoningEffort).toBeUndefined();
});

test("secrets are redacted in the stored payload", async () => {
  const { repository } = fakeRepository();
  const { store, puts } = fakeArtifactStore();
  const hook = createProviderModelCallTraceHook({ repository, mode: "full", artifactStore: store });

  await runWithProviderCallContext(attribution, async () => {
    await hook(traceEvent({ requestBody: { Authorization: "Bearer sk-secret", input: [] } }));
  });

  const serialized = String(puts[0]?.body);
  expect(serialized).not.toContain("sk-secret");
  expect(serialized).toContain("[REDACTED]");
});

test("payloads over 512KB truncate request.input and response and flag the row", async () => {
  const { repository, inserts } = fakeRepository();
  const { store, puts } = fakeArtifactStore();
  const hook = createProviderModelCallTraceHook({ repository, mode: "full", artifactStore: store });
  const huge = "x".repeat(600 * 1024);

  await runWithProviderCallContext(attribution, async () => {
    await hook(traceEvent({ requestBody: { input: huge }, responseBody: { id: "resp_abc", status: "completed", big: huge } }));
  });

  expect(inserts[0]?.truncated).toBe(true);
  const payload = JSON.parse(String(puts[0]?.body)) as { request: { input: unknown }; response: unknown };
  expect(payload.request.input).toMatchObject({ truncated: true });
  expect(payload.response).toMatchObject({ truncated: true });
});

// Type guard so the mode union stays referenced (compile-time only).
const _modes: ProviderModelCallTraceMode[] = ["off", "meta_only", "full"];
void _modes;
