// Profile build DTO schemas for build scope, candidate observations, and merge patches.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  strictContractObject
} from "./core";

export const profileBuildScopeSchema = strictContractObject({
  workspaceId: idStringSchema,
  sourceDocumentIds: z.array(idStringSchema),
  targetRoleIds: z.array(idStringSchema),
  contextRoleIds: z.array(idStringSchema),
  otherRoleIds: z.array(idStringSchema),
  policyVersion: z.string().min(1)
});

export const profileBuildRunStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "completed_no_delta",
  "failed",
  "cancelled"
]);

export const profileBuildStepStatusSchema = z.enum(["queued", "running", "succeeded", "rejected", "failed", "skipped"]);

export const workflowToolKindSchema = z.enum([
  "normalize",
  "speaker_binding",
  "role_classification",
  "extract",
  "merge",
  "version_save",
  "head_update",
  "trace"
]);

export const startProfileBuildRequestSchema = strictContractObject({
  sourceDocumentIds: z.array(idStringSchema).min(1),
  targetRoleIds: z.array(idStringSchema).min(1),
  contextRoleIds: z.array(idStringSchema).optional(),
  otherRoleIds: z.array(idStringSchema).optional(),
  policyVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  modelRef: z.string().min(1).optional()
});

export const profileBuildRunSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sourceDocumentIds: z.array(idStringSchema),
  targetRoleIds: z.array(idStringSchema),
  contextRoleIds: z.array(idStringSchema),
  otherRoleIds: z.array(idStringSchema),
  status: profileBuildRunStatusSchema,
  policyVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  modelRef: z.string().min(1).optional(),
  resultSummary: z.record(z.string(), z.unknown()),
  warnings: z.array(z.string()),
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const profileBuildStepSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  stepName: z.string().min(1),
  status: profileBuildStepStatusSchema,
  inputRef: z.record(z.string(), z.unknown()),
  outputSummary: z.record(z.string(), z.unknown()),
  errorSummary: z.record(z.string(), z.unknown()).optional(),
  startedAt: isoDateTimeStringSchema.optional(),
  finishedAt: isoDateTimeStringSchema.optional(),
  createdAt: isoDateTimeStringSchema
});

export const workflowToolCallSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema.optional(),
  toolName: z.string().min(1),
  toolKind: workflowToolKindSchema,
  inputSummary: z.record(z.string(), z.unknown()),
  outputSummary: z.record(z.string(), z.unknown()),
  status: profileBuildStepStatusSchema,
  idempotencyKey: z.string().min(1),
  createdAt: isoDateTimeStringSchema
});

export const profileBuildOutboxSummarySchema = strictContractObject({
  id: idStringSchema,
  queueName: z.literal("profile-build"),
  jobName: z.literal("start_profile_build"),
  jobId: z.string().min(1)
});

export const startProfileBuildResponseSchema = strictContractObject({
  run: profileBuildRunSchema,
  steps: z.array(profileBuildStepSchema),
  outbox: profileBuildOutboxSummarySchema
});

export const candidateEvidencePointerSchema = strictContractObject({
  messageId: z.string().min(1),
  quote: z.string().min(1),
  role: z.enum(["support", "counter"]).optional()
});

export const candidateScopeHintSchema = strictContractObject({
  topicLabel: z.string().min(1).optional(),
  counterpartSpeakerLabel: z.string().min(1).optional(),
  situationLabel: z.string().min(1).optional()
});

export const candidateObservationSchema = strictContractObject({
  claim: z.string().min(1),
  evidencePointers: z.array(candidateEvidencePointerSchema).min(1),
  scopeHint: candidateScopeHintSchema.optional()
});

export const profilePatchSignalSchema = strictContractObject({
  targetRoleHint: z.string().min(1),
  section: profileSectionSchema,
  observations: z.array(candidateObservationSchema).min(1),
  warnings: z.array(z.string().min(1)).optional()
});

export const profileMergePatchSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema,
  verifiedSignalIds: z.array(idStringSchema),
  sectionPatchRefs: z.array(idStringSchema),
  warnings: z.array(z.string()),
  createdAt: isoDateTimeStringSchema
});

export type ProfileBuildScope = z.infer<typeof profileBuildScopeSchema>;
export type ProfileBuildRunStatus = z.infer<typeof profileBuildRunStatusSchema>;
export type ProfileBuildStepStatus = z.infer<typeof profileBuildStepStatusSchema>;
export type WorkflowToolKind = z.infer<typeof workflowToolKindSchema>;
export type StartProfileBuildRequest = z.infer<typeof startProfileBuildRequestSchema>;
export type ProfileBuildRun = z.infer<typeof profileBuildRunSchema>;
export type ProfileBuildStep = z.infer<typeof profileBuildStepSchema>;
export type WorkflowToolCall = z.infer<typeof workflowToolCallSchema>;
export type ProfileBuildOutboxSummary = z.infer<typeof profileBuildOutboxSummarySchema>;
export type StartProfileBuildResponse = z.infer<typeof startProfileBuildResponseSchema>;
export type CandidateEvidencePointer = z.infer<typeof candidateEvidencePointerSchema>;
export type CandidateScopeHint = z.infer<typeof candidateScopeHintSchema>;
export type CandidateObservation = z.infer<typeof candidateObservationSchema>;
export type ProfilePatchSignal = z.infer<typeof profilePatchSignalSchema>;
export type ProfileMergePatch = z.infer<typeof profileMergePatchSchema>;
