import { z } from "zod";

export const providerEnvSchema = z
  .object({
    TEXT_BASE_URL: z.string().url(),
    TEXT_ENDPOINT_ID: z.string().min(1),
    TEXT_API_KEY: z.string().min(1)
  })
  .strict();

export const providerAvailabilityResultSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("provider-healthy"),
      endpoint: z.string().url(),
      model: z.string().min(1),
      apiKey: z.literal("[redacted]"),
      responseId: z.string().min(1).optional()
    })
    .strict(),
  z
    .object({
      status: z.literal("provider-unavailable"),
      reason: z.enum(["missing-env", "http-error", "request-failed", "timeout"]),
      endpoint: z.string().url().nullable(),
      model: z.string().min(1).nullable(),
      apiKey: z.literal("[redacted]").nullable(),
      missing: z.array(z.enum(["TEXT_BASE_URL", "TEXT_ENDPOINT_ID", "TEXT_API_KEY"])).optional(),
      httpStatus: z.number().int().min(400).max(599).optional(),
      redactedError: z.string().optional(),
      message: z.string().optional()
    })
    .strict()
]);

export type ProviderEnv = z.infer<typeof providerEnvSchema>;
export type ProviderAvailabilityResult = z.infer<typeof providerAvailabilityResultSchema>;
