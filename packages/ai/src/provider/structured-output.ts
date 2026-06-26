import type { z } from "zod";

import type { LlmProviderTrace } from "./provider.js";

export type AiResult<T, E = AiProviderOutputError> = { ok: true; value: T } | { ok: false; error: E };

export class AiProviderOutputError extends Error {
  constructor(
    readonly code: "schema_validation_failed",
    message: string,
    readonly cause?: unknown
  ) {
    super(message);
  }
}

export function parseStructuredProviderOutput<TSchema extends z.ZodType>(
  trace: LlmProviderTrace,
  schema: TSchema
): AiResult<z.infer<TSchema>> {
  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(trace.rawText);
  } catch (cause) {
    return {
      ok: false,
      error: new AiProviderOutputError("schema_validation_failed", "Provider output was not valid JSON", cause)
    };
  }

  const parsed = schema.safeParse(parsedJson);
  if (!parsed.success) {
    return {
      ok: false,
      error: new AiProviderOutputError(
        "schema_validation_failed",
        `Provider output failed schema validation for request ${trace.requestId}`,
        parsed.error
      )
    };
  }

  return { ok: true, value: parsed.data };
}
