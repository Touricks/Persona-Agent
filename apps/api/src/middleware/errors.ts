import type { Context, Next } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { apiErrorResponseSchema, errorCodeSchema, recoverabilitySchema } from "@persona-agent/contracts";

export async function errorMiddleware(c: Context, next: Next) {
  try {
    await next();
  } catch (error) {
    return errorResponse(c, error);
  }
}

export function errorResponse(c: Context, error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown error";
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    errorCodeSchema.safeParse(error.code).success
      ? error.code
      : "internal_error";
  const recoverability =
    typeof error === "object" &&
    error !== null &&
    "recoverability" in error &&
    recoverabilitySchema.safeParse(error.recoverability).success
      ? error.recoverability
      : code === "binding_required"
        ? "bind_speakers"
        : "contact_support";
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status >= 400 &&
    error.status < 600
      ? error.status
      : code === "binding_required"
        ? 409
        : 500;
  const details =
    typeof error === "object" && error !== null && "details" in error && Array.isArray(error.details)
      ? error.details
      : [];

  return c.json(
    apiErrorResponseSchema.parse({
      error: {
        code,
        message,
        recoverability,
        details
      }
    }),
    status as ContentfulStatusCode
  );
}
