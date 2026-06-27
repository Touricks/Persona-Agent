import { z } from "zod";

export const errorCodes = [
  "invalid_request",
  "internal_error",
  "not_found",
  "dependency_unavailable",
  "queue_publish_failed",
  "provider_failed",
  "schema_validation_failed",
  "evidence_validation_failed",
  "commit_failed",
  "head_conflict",
  "invalid_reference",
  "persona_head_not_found",
  "persona_document_not_found",
  "retryable_conflict",
  "runtime_not_ready",
  "boundary_violation"
] as const;

export const recoverabilityValues = [
  "revise_input",
  "retry_later",
  "retry",
  "retry_after_policy_fix",
  "retry_after_schema_fix",
  "inspect_audit_trace",
  "contact_support",
  "none"
] as const;

export const errorCodeSchema = z.enum(errorCodes);
export const recoverabilitySchema = z.enum(recoverabilityValues);

export const userVisibleErrorSchema = z
  .object({
    code: errorCodeSchema,
    message: z.string().min(1),
    recoverability: recoverabilitySchema,
    details: z.array(z.unknown()).default([])
  })
  .strict();

export const apiErrorResponseSchema = z
  .object({
    error: userVisibleErrorSchema
  })
  .strict();

export type ErrorCode = z.infer<typeof errorCodeSchema>;
export type Recoverability = z.infer<typeof recoverabilitySchema>;
export type UserVisibleError = z.infer<typeof userVisibleErrorSchema>;
