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
  expect(requestBody).toMatchObject({ model: "endpoint_merge", store: false, stream: false, max_output_tokens: 8192 });
  expect(JSON.stringify(requestBody)).toContain("schema_profile_merge_decision_output_v1");
  expect(result.parsedJson).toEqual(decisions);
  expect(result.responseId).toBe("resp_merge_success");
});

test("Responses merge provider raises a redacted boundary error on HTTP failure", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(jsonResponse({ error: { code: "overloaded" } }, 503));
  vi.stubGlobal("fetch", fetcher);
  const provider = new ResponsesProfileMergeProvider(providerConfig(), { enabled: false, traceFilePath: "" });

  const failure = await provider.generateProfileMergeDecisions(providerRequest()).catch((error: unknown) => error);

  expect(failure).toBeInstanceOf(ProfileMergeProviderError);
  expect((failure as Error).message).toContain("HTTP 503");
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
    jsonSchemaId: "schema.profile.merge.decision.output.v1",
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

// Creates a Response object for provider fetch tests.
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
