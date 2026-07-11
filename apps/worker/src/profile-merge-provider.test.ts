// Unit tests for the Responses API profile merge decision provider boundary.
import { afterEach, expect, test, vi } from "vitest";
import {
  ProfileMergeProviderError,
  ResponsesProfileMergeProvider,
  type ProfileMergeProviderRequest
} from "./profile-merge-provider";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("Responses merge provider sends strict json_schema body and returns parsed decisions", async () => {
  const decisions = { decisions: [{ observationRecordId: "observation_1", action: "add", subsection: "identityFacts" }] };
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody(JSON.stringify(decisions))));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesProfileMergeProvider(providerConfig(), { enabled: false, traceFilePath: "" });

  const result = await provider.generateProfileMergeDecisions(providerRequest());
  const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;

  expect(fetcher.mock.calls[0]?.[0]).toBe("https://provider.example/api/v3/responses");
  // 094 slice 1: the default merge budget is 16384 (reasoning tokens count against max_output_tokens).
  expect(requestBody).toMatchObject({ model: "endpoint_merge", store: false, stream: false, max_output_tokens: 16384 });
  // 094 slice 1: reasoning effort defaults to medium (091/D4) when no override is injected.
  expect(requestBody.reasoning).toEqual({ effort: "medium" });
  expect(JSON.stringify(requestBody)).toContain("schema_profile_merge_decision_output_v2");
  expect(result.parsedJson).toEqual(decisions);
  expect(result.responseId).toBe("resp_merge_success");
});

test("Responses merge provider sends the injected reasoning effort override", async () => {
  const decisions = { decisions: [] };
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerSuccessBody(JSON.stringify(decisions))));
  vi.stubGlobal("fetch", fetcher);
  // 094 slice 1: dev-worker injects env PROFILE_MERGE_REASONING_EFFORT through the constructor.
  const provider = new ResponsesProfileMergeProvider(providerConfig(), { enabled: false, traceFilePath: "" }, "low");

  await provider.generateProfileMergeDecisions(providerRequest());
  const requestBody = JSON.parse(String((fetcher.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;

  expect(requestBody.reasoning).toEqual({ effort: "low" });
});

test("Responses merge provider raises a redacted boundary error on HTTP failure", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "overloaded" } }, 503));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesProfileMergeProvider(providerConfig(), { enabled: false, traceFilePath: "" });

  const failure = await provider.generateProfileMergeDecisions(providerRequest()).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(ProfileMergeProviderError);
  expect((failure as Error).message).toContain("HTTP 503");
  expect((failure as Error).message).not.toContain("secret-key");
  // An HTTP transport failure is not a truncation — the merge service keeps its retry params unchanged.
  expect((failure as ProfileMergeProviderError).truncated).toBe(false);
});

// 094 slice 1: an incomplete provider status (reasoning burned the output budget before emitting JSON) is
// surfaced as a machine-discernible truncation marker so the merge service escalates the retry budget
// instead of string-matching the error message.
test("Responses merge provider surfaces a truncation marker on an incomplete provider status", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse(providerIncompleteBody(), 200));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesProfileMergeProvider(providerConfig(), { enabled: false, traceFilePath: "" });

  const failure = await provider.generateProfileMergeDecisions(providerRequest()).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(ProfileMergeProviderError);
  expect((failure as ProfileMergeProviderError).truncated).toBe(true);
  expect((failure as ProfileMergeProviderError).providerStatus).toBe("incomplete");
  expect((failure as Error).message).not.toContain("secret-key");
});

// Builds a representative provider config for test calls.
function providerConfig() {
  return {
    apiKey: "secret-key",
    baseUrl: "https://provider.example/api/v3/responses",
    endpointId: "endpoint_merge",
    timeoutMs: 1000
  };
}

// Builds a representative merge decision provider request.
function providerRequest(): ProfileMergeProviderRequest {
  return {
    systemPrompt: "merge system prompt",
    taskPrompt: "merge task prompt",
    jsonSchemaId: "schema.profile.merge.decision.output.v2",
    jsonSchema: { type: "object", properties: { decisions: { type: "array", items: { type: "object" } } }, required: ["decisions"], additionalProperties: false },
    policyVersion: "persona-memory-v10-p0",
    promptTemplateId: "prompt.profile.merge.patch.v1",
    providerInput: { profileBuildRunId: "run_1", targetRoleId: "role_1", currentDocument: {}, observations: [], outputContract: "Return { decisions }." },
    providerSurfaceId: "profile.merge.patch.v1"
  };
}

// Builds a successful Responses API body with nested output text.
function providerSuccessBody(outputText: string): Record<string, unknown> {
  return {
    id: "resp_merge_success",
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: outputText }] }],
    usage: { input_tokens: 40, output_tokens: 12 }
  };
}

// Builds a Responses API body that finished with an incomplete status (max_output_tokens truncation).
function providerIncompleteBody(): Record<string, unknown> {
  return {
    id: "resp_merge_incomplete",
    status: "incomplete",
    incomplete_details: { reason: "max_output_tokens" },
    output: [],
    usage: { input_tokens: 40, output_tokens: 16384, output_tokens_details: { reasoning_tokens: 16384 } }
  };
}

// Creates a Response object for provider fetch tests.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
