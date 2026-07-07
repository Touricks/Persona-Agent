// Queue payload schemas for PersonaMemory v10 Redis/BullMQ runtime contracts.
import { z } from "zod";
import {
  idStringSchema,
  isoDateTimeStringSchema,
  profileSectionSchema,
  sourceRetentionPolicySchema,
  strictContractObject
} from "./core";

export const queueNameSchema = z.enum([
  "import-normalization",
  "profile-build",
  "profile-extraction",
  "profile-merge",
  "persona-version",
  "chat-response",
  "chat-transcript-import",
  "outbox-publish",
  "persona-embedding"
]);

export const queueJobNameSchema = z.enum([
  "normalize_source",
  "start_profile_build",
  "extract_profile_patch",
  "merge_profile_patch",
  "save_persona_version",
  "generate_persona_chat_reply",
  "import_agent_chat_transcript",
  "publish_pending_outbox",
  "index_persona_embeddings"
]);

export const normalizeSourcePayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  sourceDocumentId: idStringSchema,
  requestedAt: isoDateTimeStringSchema,
  sourceHash: z.string().min(1).optional()
});

export const startProfileBuildPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema
});

export const extractProfilePatchPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema,
  section: profileSectionSchema,
  chunkRef: z.string().min(1),
  chunkHash: z.string().min(1)
});

export const mergeProfilePatchPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema
});

export const savePersonaVersionPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  profileBuildRunId: idStringSchema,
  targetRoleId: idStringSchema,
  documentHash: z.string().min(1)
});

export const generatePersonaChatReplyPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  userMessageId: idStringSchema
});

export const importAgentChatTranscriptPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  sessionId: idStringSchema,
  sourceDocumentId: idStringSchema,
  allowedUpdateOwnerRoleId: idStringSchema,
  retentionPolicy: sourceRetentionPolicySchema.optional(),
  policyVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  modelRef: z.string().min(1).optional()
});

export const publishPendingOutboxPayloadSchema = strictContractObject({
  outboxId: idStringSchema
});

// Transfer-import async embedding backfill (ADR-020 Q6): the worker reloads the commit's document
// from Postgres and reuses indexCommit(); deterministic point ids keep retries idempotent.
export const indexPersonaEmbeddingsPayloadSchema = strictContractObject({
  workspaceId: idStringSchema,
  targetRoleId: idStringSchema,
  personaCommitId: idStringSchema
});

export const normalizeSourceTaskSchema = strictContractObject({
  queueName: z.literal("import-normalization"),
  jobName: z.literal("normalize_source"),
  payload: normalizeSourcePayloadSchema
});

export const startProfileBuildTaskSchema = strictContractObject({
  queueName: z.literal("profile-build"),
  jobName: z.literal("start_profile_build"),
  payload: startProfileBuildPayloadSchema
});

export const extractProfilePatchTaskSchema = strictContractObject({
  queueName: z.literal("profile-extraction"),
  jobName: z.literal("extract_profile_patch"),
  payload: extractProfilePatchPayloadSchema
});

export const mergeProfilePatchTaskSchema = strictContractObject({
  queueName: z.literal("profile-merge"),
  jobName: z.literal("merge_profile_patch"),
  payload: mergeProfilePatchPayloadSchema
});

export const savePersonaVersionTaskSchema = strictContractObject({
  queueName: z.literal("persona-version"),
  jobName: z.literal("save_persona_version"),
  payload: savePersonaVersionPayloadSchema
});

export const generatePersonaChatReplyTaskSchema = strictContractObject({
  queueName: z.literal("chat-response"),
  jobName: z.literal("generate_persona_chat_reply"),
  payload: generatePersonaChatReplyPayloadSchema
});

export const importAgentChatTranscriptTaskSchema = strictContractObject({
  queueName: z.literal("chat-transcript-import"),
  jobName: z.literal("import_agent_chat_transcript"),
  payload: importAgentChatTranscriptPayloadSchema
});

export const publishPendingOutboxTaskSchema = strictContractObject({
  queueName: z.literal("outbox-publish"),
  jobName: z.literal("publish_pending_outbox"),
  payload: publishPendingOutboxPayloadSchema
});

export const indexPersonaEmbeddingsTaskSchema = strictContractObject({
  queueName: z.literal("persona-embedding"),
  jobName: z.literal("index_persona_embeddings"),
  payload: indexPersonaEmbeddingsPayloadSchema
});

export const queueTaskSchema = z.discriminatedUnion("jobName", [
  normalizeSourceTaskSchema,
  startProfileBuildTaskSchema,
  extractProfilePatchTaskSchema,
  mergeProfilePatchTaskSchema,
  savePersonaVersionTaskSchema,
  generatePersonaChatReplyTaskSchema,
  importAgentChatTranscriptTaskSchema,
  publishPendingOutboxTaskSchema,
  indexPersonaEmbeddingsTaskSchema
]);

export type QueueName = z.infer<typeof queueNameSchema>;
export type QueueJobName = z.infer<typeof queueJobNameSchema>;
export type NormalizeSourcePayload = z.infer<typeof normalizeSourcePayloadSchema>;
export type StartProfileBuildPayload = z.infer<typeof startProfileBuildPayloadSchema>;
export type ExtractProfilePatchPayload = z.infer<typeof extractProfilePatchPayloadSchema>;
export type MergeProfilePatchPayload = z.infer<typeof mergeProfilePatchPayloadSchema>;
export type SavePersonaVersionPayload = z.infer<typeof savePersonaVersionPayloadSchema>;
export type GeneratePersonaChatReplyPayload = z.infer<typeof generatePersonaChatReplyPayloadSchema>;
export type ImportAgentChatTranscriptPayload = z.infer<typeof importAgentChatTranscriptPayloadSchema>;
export type PublishPendingOutboxPayload = z.infer<typeof publishPendingOutboxPayloadSchema>;
export type IndexPersonaEmbeddingsPayload = z.infer<typeof indexPersonaEmbeddingsPayloadSchema>;
export type QueueTask = z.infer<typeof queueTaskSchema>;
