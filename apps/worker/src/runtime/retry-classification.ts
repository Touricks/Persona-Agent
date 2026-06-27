import { ZodError } from "zod";

import type { ErrorCode, Recoverability } from "@persona-agent/contracts";

export interface QueueRuntimeErrorInput {
  code: ErrorCode;
  message: string;
  recoverability: Recoverability;
  cause?: unknown;
}

export class QueueRuntimeError extends Error {
  readonly code: ErrorCode;
  readonly recoverability: Recoverability;
  override readonly cause?: unknown;

  constructor(input: QueueRuntimeErrorInput) {
    super(input.message);
    this.code = input.code;
    this.recoverability = input.recoverability;
    this.cause = input.cause;
  }
}

export interface RetryClassification {
  errorCode: ErrorCode;
  retryable: boolean;
  final: boolean;
  reason: string;
  recoverability: Recoverability;
  visibility: "operator" | "audit" | "user";
}

export function classifyQueueError(error: unknown): RetryClassification {
  if (error instanceof ZodError) {
    return {
      errorCode: "schema_validation_failed",
      retryable: false,
      final: true,
      reason: "Payload schema validation failed.",
      recoverability: "revise_input",
      visibility: "audit"
    };
  }

  if (error instanceof QueueRuntimeError) {
    return classificationForRuntimeError(error);
  }

  if (isDependencyUnavailable(error)) {
    return {
      errorCode: "dependency_unavailable",
      retryable: true,
      final: false,
      reason: "Runtime dependency is unavailable.",
      recoverability: "retry",
      visibility: "operator"
    };
  }

  return {
    errorCode: "internal_error",
    retryable: false,
    final: true,
    reason: error instanceof Error ? error.message : "Unknown queue runtime error.",
    recoverability: "contact_support",
    visibility: "operator"
  };
}

function classificationForRuntimeError(error: QueueRuntimeError): RetryClassification {
  if (error.code === "dependency_unavailable" || error.recoverability === "retry") {
    return {
      errorCode: error.code,
      retryable: true,
      final: false,
      reason: error.message,
      recoverability: "retry",
      visibility: "operator"
    };
  }

  if (error.code === "provider_failed" && error.recoverability === "retry_later") {
    return {
      errorCode: error.code,
      retryable: true,
      final: false,
      reason: error.message,
      recoverability: "retry_later",
      visibility: "audit"
    };
  }

  return {
    errorCode: error.code,
    retryable: false,
    final: true,
    reason: error.message,
    recoverability: error.recoverability,
    visibility: error.code === "provider_failed" ? "audit" : "operator"
  };
}

function isDependencyUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const code = "code" in error ? String(error.code) : "";
  return ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "57P01", "08006", "08001"].includes(code);
}
