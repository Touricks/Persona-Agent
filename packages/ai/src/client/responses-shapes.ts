// Pure helpers for parsing OpenAI-compatible Responses API bodies and redacting provider errors.
import { ArkResponsesClientError } from "./errors";

// Parses a provider response body into a record or raises a redacted transport error.
export function parseResponseBody(bodyText: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(bodyText);
    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new ArkResponsesClientError("Provider response was not valid JSON.");
  }
}

// Extracts final output text from Responses API output arrays.
export function extractOutputText(body: Record<string, unknown>): string {
  if (typeof body.output_text === "string" && body.output_text.length > 0) {
    return body.output_text;
  }

  const output = Array.isArray(body.output) ? body.output : [];
  return output
    .filter(isRecord)
    .filter((item) => item.type === "message")
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .filter(isRecord)
    .filter((content) => content.type === "output_text")
    .map((content) => (typeof content.text === "string" ? content.text : ""))
    .join("");
}

// Extracts function_call output items with parsed arguments and stable call ids.
export function extractFunctionToolCalls(body: Record<string, unknown>): Array<{ name: string; args: Record<string, unknown>; callId: string }> {
  const output = Array.isArray(body.output) ? body.output : [];
  return output
    .filter(isRecord)
    .filter((item) => item.type === "function_call" && typeof item.name === "string")
    .map((item, index) => ({
      name: String(item.name),
      args: parseToolArguments(item.arguments),
      callId: typeof item.call_id === "string" ? item.call_id : typeof item.id === "string" ? item.id : `tool_call_${index}`
    }));
}

// Parses provider tool arguments whether returned as JSON text or an object.
export function parseToolArguments(value: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== "string") {
    return {};
  }
  try {
    const parsed = JSON.parse(value);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// Parses provider output text as JSON while preserving invalid content for schema rejection.
export function parseProviderJsonWithFallback(outputText: string): unknown {
  try {
    return JSON.parse(outputText);
  } catch {
    return { invalidProviderJson: outputText.slice(0, 500) };
  }
}

// Extracts a concise provider error message without including request secrets.
export function summarizeProviderErrorBody(body: Record<string, unknown>): string {
  const error = body.error;
  if (isRecord(error)) {
    const message = typeof error.message === "string" ? error.message : undefined;
    const code = typeof error.code === "string" ? error.code : undefined;
    return [code, message].filter((value): value is string => value !== undefined && value.length > 0).join(" ").slice(0, 500);
  }
  const message = typeof body.message === "string" ? body.message : undefined;
  return (message ?? "no provider error body").slice(0, 500);
}

// Narrows unknown values to records.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
