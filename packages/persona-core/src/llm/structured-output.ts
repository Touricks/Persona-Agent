import type { z } from "zod";

import { DomainError } from "../domain-error.js";
import { err, ok, type Result } from "../result.js";
import type { LlmProviderTrace } from "./provider.js";

export function parseStructuredProviderOutput<TSchema extends z.ZodType>(
  trace: LlmProviderTrace,
  schema: TSchema
): Result<z.infer<TSchema>, DomainError> {
  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(trace.rawText);
  } catch (cause) {
    return err<DomainError>(
      new DomainError("schema_validation_failed", "Provider output was not valid JSON", cause)
    );
  }

  const parsed = schema.safeParse(parsedJson);
  if (!parsed.success) {
    return err<DomainError>(
      new DomainError(
        "schema_validation_failed",
        `Provider output failed schema validation for request ${trace.requestId}`,
        parsed.error
      )
    );
  }

  return ok(parsed.data);
}
