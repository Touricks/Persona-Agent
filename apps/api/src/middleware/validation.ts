import type { Context } from "hono";
import { apiErrorResponseSchema } from "@persona-agent/contracts";
import type { ZodTypeAny } from "zod";

export async function parseJson<T extends ZodTypeAny>(c: Context, schema: T) {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch (error) {
    return {
      ok: false as const,
      response: c.json(
        apiErrorResponseSchema.parse({
          error: {
            code: "invalid_request",
            message: "Request body must be valid JSON.",
            recoverability: "revise_input",
            details: [error instanceof Error ? error.message : String(error)]
          }
        }),
        400
      )
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false as const,
      response: c.json(
        apiErrorResponseSchema.parse({
          error: {
            code: "invalid_request",
            message: "Request JSON did not match the expected schema.",
            recoverability: "revise_input",
            details: parsed.error.issues
          }
        }),
        400
      )
    };
  }
  return { ok: true as const, data: parsed.data };
}
