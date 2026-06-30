// Worker runtime error classes and failure classification helpers.
export type WorkerFailureClassification =
  | "retryable_dependency"
  | "retryable_provider"
  | "final_validation"
  | "final_invariant"
  | "cancelled";

export class WorkerRuntimeError extends Error {
  readonly classification: WorkerFailureClassification;

  // Creates a classified worker runtime error for retry and observability decisions.
  constructor(message: string, classification: WorkerFailureClassification) {
    super(message);
    this.name = "WorkerRuntimeError";
    this.classification = classification;
  }
}

export class WorkerDependencyError extends WorkerRuntimeError {
  // Creates a retryable dependency error for Redis, Postgres, or network failures.
  constructor(message: string) {
    super(message, "retryable_dependency");
    this.name = "WorkerDependencyError";
  }
}

export class WorkerProviderError extends WorkerRuntimeError {
  // Creates a retryable provider error for future provider-backed worker tasks.
  constructor(message: string) {
    super(message, "retryable_provider");
    this.name = "WorkerProviderError";
  }
}

export class WorkerFinalValidationError extends WorkerRuntimeError {
  // Creates a final validation error for malformed durable payloads.
  constructor(message: string) {
    super(message, "final_validation");
    this.name = "WorkerFinalValidationError";
  }
}

export class WorkerFinalInvariantError extends WorkerRuntimeError {
  // Creates a final invariant error for non-retryable domain violations.
  constructor(message: string) {
    super(message, "final_invariant");
    this.name = "WorkerFinalInvariantError";
  }
}

export class WorkerCancelledError extends WorkerRuntimeError {
  // Creates a cancelled error for intentionally stopped work.
  constructor(message: string) {
    super(message, "cancelled");
    this.name = "WorkerCancelledError";
  }
}

// Classifies unknown errors for worker run persistence.
export function classifyWorkerError(error: unknown): WorkerFailureClassification {
  if (error instanceof WorkerRuntimeError) {
    return error.classification;
  }

  return "retryable_dependency";
}

// Redacts common secret-bearing connection details before persisting operator-visible errors.
export function redactWorkerError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/postgres:\/\/[^@\s]+@/gi, "postgres://[redacted]@")
    .replace(/redis:\/\/[^@\s]+@/gi, "redis://[redacted]@")
    .replace(/(TEXT_API_KEY|S3_SECRET_ACCESS_KEY|REDIS_URL|DATABASE_URL)=\S+/gi, "$1=[redacted]");
}
