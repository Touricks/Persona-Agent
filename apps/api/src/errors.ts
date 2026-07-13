// Typed and redacted API error helpers for Fastify response mapping.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
export interface ApiErrorIssue {
  path: string;
  message: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId: string;
    issues?: ApiErrorIssue[];
    context?: Record<string, unknown>;
  };
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly issues?: ApiErrorIssue[];
  readonly context?: Record<string, unknown>;

  // Creates a typed API error with optional validation issue details.
  constructor(statusCode: number, code: string, message: string, issues?: ApiErrorIssue[], context?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
    if (issues !== undefined) {
      this.issues = issues;
    }
    if (context !== undefined) {
      this.context = context;
    }
  }
}

// Converts Zod parse errors into a stable API validation error.
export function apiErrorFromZodError(error: ZodError): ApiError {
  return new ApiError(
    400,
    "API_VALIDATION_ERROR",
    "Request validation failed",
    error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message
    }))
  );
}

// Redacts secret-bearing values from API error messages.
export function redactApiErrorMessage(message: string): string {
  return message
    .replace(/postgres:\/\/[^@\s]+@/gi, "postgres://[redacted]@")
    .replace(/redis:\/\/[^@\s]+@/gi, "redis://[redacted]@")
    .replace(/(TEXT_API_KEY|S3_SECRET_ACCESS_KEY|REDIS_URL|DATABASE_URL)=\S+/gi, "$1=[redacted]");
}

// Registers the Fastify error handler that emits typed API error envelopes.
export function registerApiErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler(async (error, request, reply) => {
    const apiError = normalizeApiError(error);
    await sendApiError(reply, request, apiError);
  });
}

// Sends a typed API error envelope through Fastify.
async function sendApiError(reply: FastifyReply, request: FastifyRequest, error: ApiError): Promise<void> {
  const envelope: ApiErrorEnvelope = {
    error: {
      code: error.code,
      message: redactApiErrorMessage(error.message),
      requestId: requestIdForRequest(request)
    }
  };
  if (error.issues !== undefined) {
    envelope.error.issues = error.issues;
  }
  if (error.context !== undefined) {
    envelope.error.context = error.context;
  }

  await reply.status(error.statusCode).send(envelope);
}

// Normalizes unknown thrown errors into typed API errors.
function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (error instanceof ZodError) {
    return apiErrorFromZodError(error);
  }

  const message = error instanceof Error ? error.message : String(error);
  return new ApiError(500, "API_INTERNAL_ERROR", redactApiErrorMessage(message));
}

// Resolves the request id exposed in API error envelopes.
function requestIdForRequest(request: FastifyRequest): string {
  const header = request.headers["x-request-id"];
  if (typeof header === "string" && header.length > 0) {
    return header;
  }

  return String(request.id);
}
