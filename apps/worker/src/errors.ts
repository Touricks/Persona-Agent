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

export type ProfileBuildSectionFailureStatus = "failed_provider" | "failed_validation";

export type ProfileBuildSectionFailureAction = "throw_retryable" | "throw_final" | "record_continue_partial";

export interface ProfileBuildSectionFailureRule {
  sectionStatus: ProfileBuildSectionFailureStatus;
  coreSection: boolean;
  finalAttempt: boolean;
  action: ProfileBuildSectionFailureAction;
  classification: WorkerFailureClassification | "none";
}

// Section-level failure audit table (B4, mirrors the chat P5 discipline): how each per-domain
// extraction failure maps to retry behavior. Core (role_profile) failures always abort the run;
// non-core failures retry via BullMQ while attempts remain and downgrade to completed_partial on
// the final attempt. Non-final validation failures stay retryable on purpose — single-call schema
// flakiness was the E2 total-loss cause the per-section channel exists to absorb.
export const profileBuildSectionFailureAudit: readonly ProfileBuildSectionFailureRule[] = [
  { sectionStatus: "failed_provider", coreSection: true, finalAttempt: false, action: "throw_retryable", classification: "retryable_provider" },
  { sectionStatus: "failed_provider", coreSection: true, finalAttempt: true, action: "throw_retryable", classification: "retryable_provider" },
  { sectionStatus: "failed_validation", coreSection: true, finalAttempt: false, action: "throw_retryable", classification: "retryable_provider" },
  { sectionStatus: "failed_validation", coreSection: true, finalAttempt: true, action: "throw_final", classification: "final_validation" },
  { sectionStatus: "failed_provider", coreSection: false, finalAttempt: false, action: "throw_retryable", classification: "retryable_provider" },
  { sectionStatus: "failed_provider", coreSection: false, finalAttempt: true, action: "record_continue_partial", classification: "none" },
  { sectionStatus: "failed_validation", coreSection: false, finalAttempt: false, action: "throw_retryable", classification: "retryable_provider" },
  { sectionStatus: "failed_validation", coreSection: false, finalAttempt: true, action: "record_continue_partial", classification: "none" }
] as const;

// Resolves the audited action for one section failure; unknown combinations cannot occur because the
// table is exhaustive over the two failure statuses × core × attempt-position dimensions.
export function resolveSectionFailureAction(
  sectionStatus: ProfileBuildSectionFailureStatus | string,
  coreSection: boolean,
  finalAttempt: boolean
): ProfileBuildSectionFailureRule {
  const rule = profileBuildSectionFailureAudit.find(
    (candidate) =>
      candidate.sectionStatus === sectionStatus && candidate.coreSection === coreSection && candidate.finalAttempt === finalAttempt
  );
  if (rule === undefined) {
    return {
      sectionStatus: "failed_provider",
      coreSection,
      finalAttempt,
      action: "throw_retryable",
      classification: "retryable_provider"
    };
  }

  return rule;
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
