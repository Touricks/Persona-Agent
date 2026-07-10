// Shared formatting for 087-A provider model-call trace surfaces (Persona Chat model-call refs and the
// Profile Build provider_traces channel). Maps the Ark Responses usage record onto the prompt/completion/
// reasoning/total tiers used across the Trace Console detail views, and extracts a readable prompt/output
// text pair from a lazily-loaded payload blob. Pure and framework-free so it is unit-testable in isolation.

// Maximum characters rendered for one prompt/output block; payloads are already capped at 512KB but a
// full reply instruction bundle is still too large to render inline, so long blocks are visibly truncated.
const maxRenderedTextLength = 6000;

export interface ModelCallTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  totalTokens?: number;
}

// Reads the four token tiers from an Ark Responses usage record, tolerating both the Responses field
// names (input_tokens / output_tokens / output_tokens_details.reasoning_tokens / total_tokens) and the
// Chat-Completions aliases (prompt_tokens / completion_tokens / reasoning_tokens). Absent tiers stay
// undefined so the caller can hide them instead of rendering a misleading zero.
export function formatModelCallTokenUsage(tokenUsage: Record<string, unknown> | undefined): ModelCallTokenUsage {
  if (tokenUsage === undefined) {
    return {};
  }
  const outputDetails = isRecord(tokenUsage.output_tokens_details) ? tokenUsage.output_tokens_details : undefined;
  const usage: ModelCallTokenUsage = {};
  const promptTokens = firstFiniteNumber(tokenUsage.input_tokens, tokenUsage.prompt_tokens);
  const completionTokens = firstFiniteNumber(tokenUsage.output_tokens, tokenUsage.completion_tokens);
  const reasoningTokens = firstFiniteNumber(outputDetails?.reasoning_tokens, tokenUsage.reasoning_tokens);
  const totalTokens = firstFiniteNumber(tokenUsage.total_tokens);
  if (promptTokens !== undefined) {
    usage.promptTokens = promptTokens;
  }
  if (completionTokens !== undefined) {
    usage.completionTokens = completionTokens;
  }
  if (reasoningTokens !== undefined) {
    usage.reasoningTokens = reasoningTokens;
  }
  if (totalTokens !== undefined) {
    usage.totalTokens = totalTokens;
  }

  return usage;
}

// Returns true when the usage record carried at least one recognized token tier.
export function hasModelCallTokenUsage(usage: ModelCallTokenUsage): boolean {
  return (
    usage.promptTokens !== undefined ||
    usage.completionTokens !== undefined ||
    usage.reasoningTokens !== undefined ||
    usage.totalTokens !== undefined
  );
}

export interface ModelCallPayloadTexts {
  prompt: string;
  output: string | undefined;
  error: string | undefined;
  promptTruncated: boolean;
  outputTruncated: boolean;
}

// Extracts a readable prompt/output text pair from a model-call payload blob. The prompt combines the
// request instructions (the persona/system prompt) with the user-side input JSON; the output prefers the
// provider's output_text and falls back to the raw redacted response JSON. Values are already redacted of
// credentials by the worker hook, so this only shapes them for display.
export function modelCallPayloadTexts(payload: Record<string, unknown>): ModelCallPayloadTexts {
  const request = isRecord(payload.request) ? payload.request : {};
  const promptSections: string[] = [];
  if (typeof request.instructions === "string" && request.instructions.length > 0) {
    promptSections.push(request.instructions);
  }
  if ("input" in request) {
    promptSections.push(stableJson(request.input));
  }
  const promptRaw = promptSections.length > 0 ? promptSections.join("\n\n") : stableJson(request);

  const response = "response" in payload ? payload.response : undefined;
  const outputRaw = response === undefined ? undefined : extractResponseOutputText(response) ?? stableJson(response);
  const errorRaw = "error" in payload ? stableJson(payload.error) : undefined;

  const prompt = boundText(promptRaw);
  const output = outputRaw === undefined ? undefined : boundText(outputRaw);
  const error = errorRaw === undefined ? undefined : boundText(errorRaw);

  return {
    prompt: prompt.text,
    output: output?.text,
    error: error?.text,
    promptTruncated: prompt.truncated,
    outputTruncated: output?.truncated ?? false
  };
}

// Extracts the concatenated output_text items from an Ark Responses response body, or undefined when the
// response carries no readable text (falls back to the raw JSON at the call site).
function extractResponseOutputText(response: unknown): string | undefined {
  if (!isRecord(response) || !Array.isArray(response.output)) {
    return undefined;
  }
  const texts: string[] = [];
  for (const item of response.output) {
    if (!isRecord(item) || !Array.isArray(item.content)) {
      continue;
    }
    for (const part of item.content) {
      if (isRecord(part) && part.type === "output_text" && typeof part.text === "string") {
        texts.push(part.text);
      }
    }
  }

  return texts.length === 0 ? undefined : texts.join("\n");
}

// Bounds one text block to the inline render cap, flagging truncation so the UI can show a marker.
function boundText(value: string): { text: string; truncated: boolean } {
  if (value.length <= maxRenderedTextLength) {
    return { text: value, truncated: false };
  }

  return { text: value.slice(0, maxRenderedTextLength), truncated: true };
}

// Serializes an unknown value to pretty JSON, tolerating circular structures.
function stableJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

// Returns the first finite number among the candidates, coercing numeric strings.
function firstFiniteNumber(...candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
    if (typeof candidate === "string" && candidate.trim().length > 0 && Number.isFinite(Number(candidate))) {
      return Number(candidate);
    }
  }

  return undefined;
}

// Narrows unknown values to plain records.
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
