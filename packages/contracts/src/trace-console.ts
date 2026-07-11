// Trace Console read-model schemas for read-only PersonaMemory v10 audit views.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  strictContractObject
} from "./core";
import {
  personaChatMessageSchema,
  personaChatSessionSchema,
  personaChatToolCallSchema,
  personaChatTraceSchema
} from "./chat";
import {
  profileBuildExplainabilityStepNameSchema,
  profileBuildCandidateDetailResponseSchema,
  profileBuildRunSchema,
  profileBuildRunStatusSchema,
  profileBuildStepSchema,
  profileBuildStepViewStatusSchema,
  providerTraceSchema,
  retentionCleanupResultSchema,
  workflowToolCallSchema
} from "./profile-build";
import { headMovementAuditSchema, personaVersionCommitSchema } from "./version";

export const traceIssueSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  traceScope: z.enum(["import", "binding", "profile_build", "merge", "version", "chat", "queue", "worker"]),
  scopeId: idStringSchema,
  severity: z.enum(["info", "warning", "error"]),
  issueCode: z.string().min(1),
  message: z.string().min(1),
  createdAt: isoDateTimeStringSchema
});

export const traceImportSummarySchema = strictContractObject({
  sourceDocumentId: idStringSchema,
  sourceKind: z.enum(["uploaded_conversation", "agent_chat_transcript"]),
  parseStatus: z.enum(["pending", "parsed", "warning", "failed"]),
  lifecycleStatus: z.enum(["staged", "building", "merged", "discarded", "failed"]),
  speakerCount: z.number().int().nonnegative(),
  canonicalMessageCount: z.number().int().nonnegative(),
  importQualityStatus: z.enum(["parsed", "warning", "failed"]).optional(),
  createdAt: isoDateTimeStringSchema
});

export const traceProfileBuildSummarySchema = strictContractObject({
  profileBuildRunId: idStringSchema,
  status: profileBuildRunStatusSchema,
  sourceDocumentIds: z.array(idStringSchema),
  targetRoleIds: z.array(idStringSchema),
  stepCount: z.number().int().nonnegative(),
  workflowToolCallCount: z.number().int().nonnegative(),
  providerTraceCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeStringSchema,
  updatedAt: isoDateTimeStringSchema
});

export const traceChatSessionSummarySchema = strictContractObject({
  sessionId: idStringSchema,
  status: z.enum(["active", "archived", "imported", "deleted"]),
  targetRoleId: idStringSchema,
  messageCount: z.number().int().nonnegative(),
  toolCallCount: z.number().int().nonnegative(),
  traceCount: z.number().int().nonnegative(),
  updatedAt: isoDateTimeStringSchema
});

export const traceQueueOutboxSummarySchema = strictContractObject({
  outboxId: idStringSchema,
  queueName: z.string().min(1),
  jobName: z.string().min(1),
  status: z.enum(["pending", "sent", "failed_retryable", "failed_final"]),
  attemptCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeStringSchema
});

export const traceWorkerRunSummarySchema = strictContractObject({
  workerRunId: idStringSchema,
  queueName: z.string().min(1),
  jobId: z.string().min(1),
  workerName: z.string().min(1),
  status: z.enum(["running", "succeeded", "failed_retryable", "failed_final", "cancelled"]),
  attemptNumber: z.number().int().positive(),
  startedAt: isoDateTimeStringSchema,
  finishedAt: isoDateTimeStringSchema.optional()
});

export const traceConsoleOverviewResponseSchema = strictContractObject({
  workspaceId: idStringSchema,
  imports: z.array(traceImportSummarySchema),
  profileBuilds: z.array(traceProfileBuildSummarySchema),
  chatSessions: z.array(traceChatSessionSummarySchema),
  queueOutbox: z.array(traceQueueOutboxSummarySchema),
  workerRuns: z.array(traceWorkerRunSummarySchema),
  issues: z.array(traceIssueSchema)
});

export const traceConsoleProfileBuildDetailResponseSchema = strictContractObject({
  run: profileBuildRunSchema,
  steps: z.array(profileBuildStepSchema),
  workflowToolCalls: z.array(workflowToolCallSchema),
  providerTraces: z.array(providerTraceSchema),
  candidateDetail: profileBuildCandidateDetailResponseSchema,
  mergeSummary: z.record(z.string(), z.unknown()),
  versionCommits: z.array(personaVersionCommitSchema),
  headMovements: z.array(headMovementAuditSchema),
  retentionResult: retentionCleanupResultSchema.optional(),
  issues: z.array(traceIssueSchema)
});

// One flat step-view node. The aggregate `extract_profile_patch` rollup carries its five per-section
// steps as `children` (one level of nesting only — a child never has `children`), so the timeline can
// render the section sub-steps indented under their rollup without changing any step-name coordinate.
const traceConsoleProfileBuildStepViewBaseShape = {
  stepName: profileBuildExplainabilityStepNameSchema,
  label: z.string().min(1),
  description: z.string().min(1),
  status: profileBuildStepViewStatusSchema,
  hasPersistedRow: z.boolean(),
  outputSummary: z.record(z.string(), z.unknown()),
  errorSummary: z.record(z.string(), z.unknown()).optional(),
  startedAt: isoDateTimeStringSchema.optional(),
  finishedAt: isoDateTimeStringSchema.optional()
} as const;

export const traceConsoleProfileBuildStepViewBaseSchema = strictContractObject(traceConsoleProfileBuildStepViewBaseShape);

export const traceConsoleProfileBuildStepViewSchema = strictContractObject({
  ...traceConsoleProfileBuildStepViewBaseShape,
  children: z.array(traceConsoleProfileBuildStepViewBaseSchema).optional()
});

export const traceConsoleProfileBuildDomainProgressSchema = strictContractObject({
  section: profileSectionSchema,
  label: z.string().min(1),
  status: z.enum(["not_started", "recorded"]),
  candidateCount: z.number().int().nonnegative(),
  verifiedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative()
});

export const traceConsoleProfileBuildExplainabilityResponseSchema = traceConsoleProfileBuildDetailResponseSchema.extend({
  stepViews: z.array(traceConsoleProfileBuildStepViewSchema),
  domainProgress: z.array(traceConsoleProfileBuildDomainProgressSchema)
});

export const traceConsoleReplyStatusAuditSchema = strictContractObject({
  statusToolCallCount: z.number().int().nonnegative(),
  personaMessageCount: z.number().int().nonnegative(),
  statusToolCallSeenBeforePersonaMessage: z.boolean()
});

export const traceConsoleChatDetailResponseSchema = strictContractObject({
  session: personaChatSessionSchema,
  messages: z.array(personaChatMessageSchema),
  toolCalls: z.array(personaChatToolCallSchema),
  traces: z.array(personaChatTraceSchema),
  replyStatusAudit: traceConsoleReplyStatusAuditSchema,
  issues: z.array(traceIssueSchema)
});

// 087-A provider model-call observability. Each Persona Chat provider call (every langchain retrieval
// loop round plus the final reply) leaves one DB reference row here; the large request/response blob is
// stored as a MinIO/local ArtifactStore object (A3'). The DTO carries only "answerable without opening
// the object" metadata; the payload endpoint lazily returns the blob. callKind is derived from the
// traceContext providerSurfaceId inside the worker hook (persona.reply.generate.v1 => final_reply).
export const personaChatModelCallKindSchema = z.enum(["retrieval_loop", "final_reply"]);
export const personaChatModelCallStatusSchema = z.enum(["succeeded", "failed"]);

export const personaChatModelCallRefSchema = strictContractObject({
  id: idStringSchema,
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  userMessageId: idStringSchema,
  callSeq: z.number().int().positive(),
  callKind: personaChatModelCallKindSchema,
  modelRef: z.string().min(1),
  status: personaChatModelCallStatusSchema,
  httpStatus: z.number().int().optional(),
  latencyMs: z.number().int().nonnegative(),
  tokenUsage: z.record(z.string(), z.unknown()).optional(),
  promptTemplateId: z.string().min(1).optional(),
  policyVersion: z.string().min(1).optional(),
  reasoningEffort: z.string().min(1).optional(),
  thinkingType: z.string().min(1).optional(),
  artifactUri: z.string().min(1).optional(),
  payloadSha256: z.string().min(1).optional(),
  payloadBytes: z.number().int().nonnegative().optional(),
  truncated: z.boolean(),
  errorMessage: z.string().min(1).optional(),
  createdAt: isoDateTimeStringSchema
});

export const personaChatModelCallListResponseSchema = strictContractObject({
  modelCalls: z.array(personaChatModelCallRefSchema)
});

// payload is null when the reference is dangling (meta_only gate or the object is missing); the reason
// field then explains the graceful degradation instead of returning a 404 for a real reference row.
export const personaChatModelCallPayloadResponseSchema = strictContractObject({
  ref: personaChatModelCallRefSchema,
  payload: z.record(z.string(), z.unknown()).nullable(),
  reason: z.enum(["payload_missing"]).optional()
});

// Single source of truth for the ArtifactStore object key layout so the worker hook (put) and the API
// read path (get) never diverge. The key is fully derivable from the reference row, so the read path
// reconstructs it from DTO fields rather than parsing the opaque artifactUri. The reference row id
// (callId) is part of the key so a BullMQ retry — which reruns the turn with callSeq counting from 1
// again — writes a distinct object per attempt instead of the later attempt overwriting the earlier
// one under a colliding {seq}-{kind} key and orphaning the first attempt's ref row.
export function buildPersonaChatModelCallArtifactKey(input: {
  workspaceId: string;
  sessionId: string;
  userMessageId: string;
  callSeq: number;
  callKind: z.infer<typeof personaChatModelCallKindSchema>;
  callId: string;
}): string {
  return `model-calls/${input.workspaceId}/${input.sessionId}/${input.userMessageId}/${input.callSeq}-${input.callKind}-${input.callId}.json`;
}

export type TraceIssue = z.infer<typeof traceIssueSchema>;
export type TraceImportSummary = z.infer<typeof traceImportSummarySchema>;
export type TraceProfileBuildSummary = z.infer<typeof traceProfileBuildSummarySchema>;
export type TraceChatSessionSummary = z.infer<typeof traceChatSessionSummarySchema>;
export type TraceQueueOutboxSummary = z.infer<typeof traceQueueOutboxSummarySchema>;
export type TraceWorkerRunSummary = z.infer<typeof traceWorkerRunSummarySchema>;
export type TraceConsoleOverviewResponse = z.infer<typeof traceConsoleOverviewResponseSchema>;
export type TraceConsoleProfileBuildDetailResponse = z.infer<typeof traceConsoleProfileBuildDetailResponseSchema>;
export type TraceConsoleProfileBuildStepView = z.infer<typeof traceConsoleProfileBuildStepViewSchema>;
export type TraceConsoleProfileBuildDomainProgress = z.infer<typeof traceConsoleProfileBuildDomainProgressSchema>;
export type TraceConsoleProfileBuildExplainabilityResponse = z.infer<typeof traceConsoleProfileBuildExplainabilityResponseSchema>;
export type TraceConsoleReplyStatusAudit = z.infer<typeof traceConsoleReplyStatusAuditSchema>;
export type TraceConsoleChatDetailResponse = z.infer<typeof traceConsoleChatDetailResponseSchema>;
export type PersonaChatModelCallKind = z.infer<typeof personaChatModelCallKindSchema>;
export type PersonaChatModelCallStatus = z.infer<typeof personaChatModelCallStatusSchema>;
export type PersonaChatModelCallRef = z.infer<typeof personaChatModelCallRefSchema>;
export type PersonaChatModelCallListResponse = z.infer<typeof personaChatModelCallListResponseSchema>;
export type PersonaChatModelCallPayloadResponse = z.infer<typeof personaChatModelCallPayloadResponseSchema>;
