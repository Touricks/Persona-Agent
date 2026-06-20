import { z } from "zod";

export const errorCodes = [
  "invalid_request",
  "internal_error",
  "not_found",
  "upload_failed",
  "timeline_failed",
  "cards_failed",
  "answer_failed",
  "memory_failed",
  "binding_required",
  "provider_failed",
  "schema_validation_failed"
] as const;

export const recoverabilityValues = [
  "retry_or_upload_new_file",
  "retry_after_policy_fix",
  "retry_after_prompt_or_schema_fix",
  "retry_later",
  "revise_input",
  "bind_speakers",
  "contact_support",
  "none"
] as const;

export const errorCodeSchema = z.enum(errorCodes);
export const recoverabilitySchema = z.enum(recoverabilityValues);

export const userVisibleErrorSchema = z.object({
  code: errorCodeSchema,
  message: z.string().min(1),
  recoverability: recoverabilitySchema,
  details: z.array(z.unknown()).default([])
});

export const apiErrorResponseSchema = z.object({
  error: userVisibleErrorSchema
});

export type ErrorCode = z.infer<typeof errorCodeSchema>;
export type Recoverability = z.infer<typeof recoverabilitySchema>;
export type UserVisibleError = z.infer<typeof userVisibleErrorSchema>;
