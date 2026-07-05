// Shared helpers for the B1 profile-build agentic spikes (non-production; never imported by apps/packages).
// Loads .env.local provider settings, reads local spike fixtures, and posts raw Ark /responses requests
// so measurements mirror ArkResponsesClient.generateStructuredJson without touching production code.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface SpikeEnv {
  baseUrl: string;
  endpointId: string;
  apiKey: string;
}

export interface SpikeFixtureMessage {
  messageId: string;
  speaker: string;
  text: string;
}

export interface SpikeInputFixture {
  runId: string;
  policyVersion: string;
  promptVersion: string;
  sources: Array<{ sourceDocumentId: string; srcIndex: number }>;
  messages: SpikeFixtureMessage[];
}

// Parses .env.local at the repo root and returns the TEXT_* provider settings.
export function loadSpikeEnv(repoRoot: string): SpikeEnv {
  const raw = readFileSync(join(repoRoot, ".env.local"), "utf8");
  const env = new Map<string, string>();
  for (const line of raw.split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match !== null && match[1] !== undefined && match[2] !== undefined) {
      env.set(match[1], match[2].trim());
    }
  }
  const baseUrl = env.get("TEXT_BASE_URL");
  const endpointId = env.get("TEXT_ENDPOINT_ID");
  const apiKey = env.get("TEXT_API_KEY");
  if (baseUrl === undefined || endpointId === undefined || apiKey === undefined) {
    throw new Error("Spike requires TEXT_BASE_URL, TEXT_ENDPOINT_ID and TEXT_API_KEY in .env.local (External Provider Gate).");
  }

  return { baseUrl, endpointId, apiKey };
}

// Loads the exported build-scope fixture from the gitignored runtime directory.
export function loadSpikeInputFixture(repoRoot: string): SpikeInputFixture {
  const path = join(repoRoot, "runtime/dev-state/spike-fixtures/spike-input.json");
  return JSON.parse(readFileSync(path, "utf8")) as SpikeInputFixture;
}

// Builds a provider input mirroring apps/worker buildProviderExtractionInput for realistic token measurement.
export function buildSpikeProviderInput(fixture: SpikeInputFixture): Record<string, unknown> {
  return {
    profileBuildRunId: fixture.runId,
    policyVersion: fixture.policyVersion,
    promptVersion: fixture.promptVersion,
    targetRoles: [],
    speakerBindings: [],
    messages: fixture.messages,
    outputContract:
      "Return { signals: ProfilePatchSignal[], warnings?: string[] }. Do not include backend ids, role ids, source document ids, evidence ref ids, status, or product memory."
  };
}

// Mirrors the registered extraction prompt text so instructions-side tokens match production calls.
export const spikeExtractionInstructions =
  "Extract candidate persona signals from provided conversation evidence. Return only the registered JSON schema and never invent backend ids, role classes, confidence scores, or product truth.\n\n" +
  "Use source-local speaker labels, quoted evidence, and narrow claims. Every observation must cite a quote, and every evidence messageId must be copied exactly as it appears in the provided messages list. Leave merge, version save, and head movement to backend workflow tools.";

// Minimal strict schema keeping spike outputs tiny while exercising the json_schema response format.
export const spikeAckSchema = {
  type: "object",
  required: ["ack"],
  properties: { ack: { type: "string" } },
  additionalProperties: false
} as const;

export interface SpikeCallResult {
  httpStatus: number;
  latencyMs: number;
  usage: unknown;
  responseId: unknown;
  providerStatus: unknown;
  errorBody?: string;
  rateLimitHeaders: Record<string, string>;
}

// Posts one raw /responses request shaped like ArkResponsesClient.generateStructuredJson and returns usage evidence.
export async function postSpikeResponses(
  env: SpikeEnv,
  input: { providerInput: unknown; maxOutputTokens: number; instructions?: string; cachingEnabled?: boolean }
): Promise<SpikeCallResult> {
  const body = {
    model: env.endpointId,
    store: false,
    stream: false,
    instructions: input.instructions ?? spikeExtractionInstructions,
    input: [{ role: "user", content: [{ type: "input_text", text: JSON.stringify(input.providerInput) }] }],
    reasoning: { effort: "minimal" },
    max_output_tokens: input.maxOutputTokens,
    ...(input.cachingEnabled === true ? { caching: { type: "enabled" } } : {}),
    text: { format: { type: "json_schema", name: "spike_ack", schema: spikeAckSchema, strict: true } }
  };
  const startedAt = Date.now();
  const response = await fetch(`${env.baseUrl}/responses`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.apiKey}` },
    body: JSON.stringify(body)
  });
  const latencyMs = Date.now() - startedAt;
  const rateLimitHeaders: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    if (key.toLowerCase().includes("ratelimit") || key.toLowerCase() === "retry-after") {
      rateLimitHeaders[key] = value;
    }
  });
  const text = await response.text();
  if (!response.ok) {
    return { httpStatus: response.status, latencyMs, usage: null, responseId: null, providerStatus: null, errorBody: text.slice(0, 500), rateLimitHeaders };
  }
  const parsed = JSON.parse(text) as Record<string, unknown>;

  return {
    httpStatus: response.status,
    latencyMs,
    usage: parsed.usage ?? null,
    responseId: parsed.id ?? null,
    providerStatus: parsed.status ?? null,
    rateLimitHeaders
  };
}
