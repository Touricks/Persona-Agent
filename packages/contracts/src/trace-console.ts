// Canonical workspace model-call observability contracts (ADR-022).
import { z } from "zod";
import { idStringSchema, isoDateTimeStringSchema, strictContractObject } from "./core";

// Workspace model-call observability (ADR-022). These contracts describe the new, workspace-wide
// durable record and are the only current Trace Console contract surface.
export const workspaceModelCallOriginSchema = strictContractObject({
  kind: z.string().min(1),
  sessionId: idStringSchema.optional(),
  userMessageId: idStringSchema.optional(),
  profileBuildRunId: idStringSchema.optional(),
  section: z.string().min(1).optional(),
  attempt: z.number().int().positive().optional()
});

export const workspaceModelCallTokenUsageSchema = strictContractObject({
  inputTokens: z.number().int().nonnegative().optional(),
  cachedInputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  reasoningTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional()
});

export const workspaceModelCallParametersSchema = strictContractObject({
  reasoningEffort: z.string().min(1).optional(),
  thinkingType: z.string().min(1).optional(),
  maxOutputTokens: z.number().int().positive().optional(),
  stream: z.boolean().optional()
});

export const workspaceModelCallCaptureFailureSchema = strictContractObject({
  code: z.literal("capture_size_limit_exceeded"),
  measuredBytes: z.number().int().nonnegative(),
  limitBytes: z.number().int().positive(),
  noCompleteRecordRetained: z.literal(true)
});

export const workspaceModelCallErrorSchema = strictContractObject({
  name: z.string().min(1).optional(),
  code: z.string().min(1).optional(),
  message: z.string().min(1)
});

export const workspaceModelCallRecoveryCopySchema = strictContractObject({
  state: z.enum(["pending", "ready", "missing"]),
  sha256: z.string().min(1).optional()
});

export const workspaceModelCallCompleteCaptureSchema = strictContractObject({
  state: z.literal("complete"),
  completeRecordSha256: z.string().min(1),
  redactionVersion: z.literal("model-call-redaction.v1"),
  recoveryCopy: workspaceModelCallRecoveryCopySchema
});

export const workspaceModelCallRecordSchema = strictContractObject({
  schemaVersion: z.literal("workspace-model-call-record.v1"),
  modelCallId: idStringSchema,
  workspaceId: idStringSchema,
  origin: workspaceModelCallOriginSchema,
  provider: z.string().min(1),
  modelRef: z.string().min(1),
  endpointPath: z.string().min(1),
  providerSurfaceId: z.string().min(1),
  promptTemplateId: z.string().min(1),
  promptVersion: z.string().min(1),
  contentHash: z.string().min(1),
  experimentArm: z.string().min(1),
  promptContractId: z.string().min(1),
  supplyLayoutId: z.string().min(1),
  responseSchemaId: z.string().min(1),
  policyVersion: z.string().min(1),
  startedAt: isoDateTimeStringSchema,
  completedAt: isoDateTimeStringSchema,
  durationMs: z.number().int().nonnegative(),
  status: z.enum(["succeeded", "failed"]),
  httpStatus: z.number().int().optional(),
  providerStatus: z.string().min(1).optional(),
  providerResponseId: z.string().min(1).optional(),
  tokenUsage: workspaceModelCallTokenUsageSchema.optional(),
  parameters: workspaceModelCallParametersSchema,
  capture: workspaceModelCallCompleteCaptureSchema,
  input: strictContractObject({
    instructions: z.string().optional(),
    messagesOrStructuredInput: z.unknown(),
    tools: z.array(z.unknown()).optional(),
    parameters: workspaceModelCallParametersSchema
  }),
  output: strictContractObject({
    response: z.unknown().optional(),
    modelToolCalls: z.array(z.unknown()).optional()
  }).optional(),
  providerResult: strictContractObject({
    responseId: z.string().min(1).optional(),
    finishReason: z.string().min(1).optional(),
    httpStatus: z.number().int().optional()
  }).optional(),
  error: workspaceModelCallErrorSchema.optional()
});

export const workspaceModelCallMetadataSchema = strictContractObject({
  modelCallId: idStringSchema,
  workspaceId: idStringSchema,
  origin: workspaceModelCallOriginSchema,
  provider: z.string().min(1),
  modelRef: z.string().min(1),
  endpointPath: z.string().min(1),
  providerSurfaceId: z.string().min(1),
  promptTemplateId: z.string().min(1),
  promptVersion: z.string().min(1),
  contentHash: z.string().min(1),
  experimentArm: z.string().min(1),
  promptContractId: z.string().min(1),
  supplyLayoutId: z.string().min(1),
  responseSchemaId: z.string().min(1),
  policyVersion: z.string().min(1),
  startedAt: isoDateTimeStringSchema,
  completedAt: isoDateTimeStringSchema,
  durationMs: z.number().int().nonnegative(),
  status: z.enum(["succeeded", "failed"]),
  httpStatus: z.number().int().optional(),
  providerStatus: z.string().min(1).optional(),
  providerResponseId: z.string().min(1).optional(),
  captureState: z.enum(["payload_pending", "payload_ready", "payload_missing", "payload_expired", "capture_size_limit_exceeded"]),
  captureFailure: workspaceModelCallCaptureFailureSchema.optional(),
  tokenUsage: workspaceModelCallTokenUsageSchema.optional(),
  parameters: workspaceModelCallParametersSchema,
  error: workspaceModelCallErrorSchema.optional()
});

// The canonical workspace Trace list is intentionally metadata-only. Full effective input/output is
// available only through the separately authorized detail endpoint after it has read the current
// canonical events.json snapshot; neither DTO exposes an object-store key or URI.
// The retention aggregate is workspace-scoped and intentionally body-free. It is present under every
// list availability envelope, including `current`, so an empty retained timeline never implies that a
// workspace has no older model-call history. In particular it does not retain an event id, hash, object
// key, prompt, output, or tombstone that could turn an unknown detail request into an expiry assertion.
export const workspaceModelCallRetentionAvailabilitySchema = strictContractObject({
  reason: z.literal("retention_expired").nullable(),
  unavailableCount: z.number().int().nonnegative(),
  range: strictContractObject({
    oldestStartedAt: isoDateTimeStringSchema,
    newestStartedAt: isoDateTimeStringSchema
  }).optional()
});

// A warning is a complete, readable canonical snapshot that is approaching the fixed 64 MiB limit.
// It is deliberately distinct from `current`: clients must show the capacity fact rather than silently
// treating the snapshot as an unqualified success. No record is dropped at this threshold.
export const workspaceModelCallSnapshotCapacityWarningDetailSchema = strictContractObject({
  candidateBytes: z.number().int().nonnegative(),
  warningBytes: z.literal(48 * 1024 * 1024),
  limitBytes: z.literal(64 * 1024 * 1024),
  retainedCount: z.number().int().nonnegative(),
  retention: workspaceModelCallRetentionAvailabilitySchema
});

export const workspaceModelCallAvailabilitySchema = strictContractObject({
  state: z.enum(["current", "warning", "pending", "stale", "failed", "unavailable"]),
  code: z.string().min(1).optional(),
  detail: z.record(z.string(), z.unknown()).optional()
}).superRefine((value, context) => {
  if (value.state !== "warning") {
    return;
  }
  if (value.code !== "trace_snapshot_capacity_warning") {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["code"],
      message: "warning availability requires trace_snapshot_capacity_warning"
    });
  }
  const parsedDetail = workspaceModelCallSnapshotCapacityWarningDetailSchema.safeParse(value.detail);
  if (!parsedDetail.success) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["detail"],
      message: "warning availability requires fixed snapshot-capacity detail"
    });
  }
});

export const workspaceModelCallListResponseSchema = strictContractObject({
  modelCalls: z.array(workspaceModelCallMetadataSchema),
  nextCursor: z.string().min(1).optional(),
  availability: workspaceModelCallAvailabilitySchema
});

export const workspaceModelCallDetailResponseSchema = strictContractObject({
  modelCall: workspaceModelCallMetadataSchema,
  // Undefined when an honest capture/snapshot/retention availability state prevents a complete
  // canonical record from being served. It is never reconstructed from a legacy row or recovery key.
  record: workspaceModelCallRecordSchema.optional(),
  availability: workspaceModelCallAvailabilitySchema
});

export const workspaceModelCallSnapshotSchema = strictContractObject({
  schemaVersion: z.literal("workspace-model-call-events.snapshot.v1"),
  workspaceId: idStringSchema,
  generation: z.number().int().nonnegative(),
  consistency: z.literal("eventual"),
  updatedAt: isoDateTimeStringSchema,
  order: z.array(z.string().min(1)),
  availability: z.record(z.string(), z.unknown()),
  events: z.array(workspaceModelCallRecordSchema)
});

export type WorkspaceModelCallOrigin = z.infer<typeof workspaceModelCallOriginSchema>;
export type WorkspaceModelCallTokenUsage = z.infer<typeof workspaceModelCallTokenUsageSchema>;
export type WorkspaceModelCallParameters = z.infer<typeof workspaceModelCallParametersSchema>;
export type WorkspaceModelCallCaptureFailure = z.infer<typeof workspaceModelCallCaptureFailureSchema>;
export type WorkspaceModelCallRecord = z.infer<typeof workspaceModelCallRecordSchema>;
export type WorkspaceModelCallMetadata = z.infer<typeof workspaceModelCallMetadataSchema>;
export type WorkspaceModelCallAvailability = z.infer<typeof workspaceModelCallAvailabilitySchema>;
export type WorkspaceModelCallSnapshotCapacityWarningDetail = z.infer<typeof workspaceModelCallSnapshotCapacityWarningDetailSchema>;
export type WorkspaceModelCallRetentionAvailability = z.infer<typeof workspaceModelCallRetentionAvailabilitySchema>;
export type WorkspaceModelCallListResponse = z.infer<typeof workspaceModelCallListResponseSchema>;
export type WorkspaceModelCallDetailResponse = z.infer<typeof workspaceModelCallDetailResponseSchema>;
export type WorkspaceModelCallSnapshot = z.infer<typeof workspaceModelCallSnapshotSchema>;
