// Queue registry and deterministic job id helpers for PersonaMemory v10 workers.
import { createHash } from "node:crypto";
import type { QueueName, QueueTask } from "@persona-memory/contracts/queue";

export const queueNames: readonly QueueName[] = [
  "import-normalization",
  "profile-build",
  "profile-extraction",
  "profile-merge",
  "persona-version",
  "chat-response",
  "chat-transcript-import",
  "outbox-publish",
  "persona-embedding"
] as const;

// Builds the deterministic idempotency key required by each queue contract.
export function buildQueueTaskIdempotencyKey(task: QueueTask): string {
  switch (task.jobName) {
    case "normalize_source":
      return `normalize:${task.payload.sourceDocumentId}:${task.payload.sourceHash ?? "source-hash-unavailable"}`;
    case "start_profile_build":
      return `profile-build:${task.payload.profileBuildRunId}`;
    case "extract_profile_patch":
      return `extract:${task.payload.profileBuildRunId}:${task.payload.targetRoleId}:${task.payload.section}:${task.payload.chunkHash}`;
    case "merge_profile_patch":
      return `merge:${task.payload.profileBuildRunId}:${task.payload.targetRoleId}`;
    case "save_persona_version":
      return `version:${task.payload.profileBuildRunId}:${task.payload.targetRoleId}:${task.payload.documentHash}`;
    case "generate_persona_chat_reply":
      return `chat:${task.payload.sessionId}:${task.payload.userMessageId}`;
    case "import_agent_chat_transcript":
      return `chat-import:${task.payload.sessionId}:${task.payload.sourceDocumentId}`;
    case "publish_pending_outbox":
      return `outbox:${task.payload.outboxId}`;
    case "index_persona_embeddings":
      return `persona-embedding:${task.payload.personaCommitId}`;
  }
}

// Builds a BullMQ-safe deterministic job id from the architecture idempotency key.
export function buildDeterministicJobId(task: QueueTask): string {
  const digest = createHash("sha256").update(buildQueueTaskIdempotencyKey(task)).digest("hex").slice(0, 32);
  return `pm_${task.queueName.replaceAll("-", "_")}_${digest}`;
}

// Extracts the workspace id from queue tasks that carry one.
export function workspaceIdForTask(task: QueueTask): string | undefined {
  if ("workspaceId" in task.payload) {
    return task.payload.workspaceId;
  }

  return undefined;
}

// Returns the worker name expected for the queue task.
export function workerNameForTask(task: QueueTask): string {
  return `${task.queueName}-worker`;
}
