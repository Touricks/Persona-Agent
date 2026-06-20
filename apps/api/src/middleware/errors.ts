import type { Context, Next } from "hono";
import { apiErrorResponseSchema, errorCodeSchema } from "@persona-agent/contracts";

export async function errorMiddleware(c: Context, next: Next) {
  try {
    await next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      errorCodeSchema.safeParse(error.code).success
        ? error.code
        : "internal_error";

    return c.json(
      apiErrorResponseSchema.parse({
        error: {
          code,
          message,
          recoverability: code === "binding_required" ? "bind_speakers" : "contact_support",
          details: []
        }
      }),
      code === "binding_required" ? 409 : 500
    );
  }
}
