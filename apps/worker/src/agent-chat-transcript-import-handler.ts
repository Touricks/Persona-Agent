// Worker handler for explicit Agent Chat transcript import tasks.
import type { AgentChatTranscriptImportResult } from "@persona-memory/contracts";
import type { QueueTask } from "@persona-memory/contracts/queue";
import { AgentChatTranscriptImportRepository, AgentChatTranscriptImportRepositoryError } from "@persona-memory/db";
import { WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";

export interface HandleAgentChatTranscriptImportTaskInput {
  repository: AgentChatTranscriptImportRepository;
  task: QueueTask;
}

// Handles chat-transcript-import queue tasks by delegating durable writes to the repository.
export async function handleAgentChatTranscriptImportTask(
  input: HandleAgentChatTranscriptImportTaskInput
): Promise<AgentChatTranscriptImportResult> {
  if (input.task.jobName !== "import_agent_chat_transcript") {
    throw new WorkerFinalValidationError(`Unsupported chat transcript import job '${input.task.jobName}'.`);
  }

  try {
    return await input.repository.importAgentChatTranscript({
      workspaceId: input.task.payload.workspaceId,
      sessionId: input.task.payload.sessionId,
      sourceDocumentId: input.task.payload.sourceDocumentId,
      allowedUpdateOwnerRoleId: input.task.payload.allowedUpdateOwnerRoleId,
      policyVersion: input.task.payload.policyVersion,
      promptVersion: input.task.payload.promptVersion,
      ...(input.task.payload.retentionPolicy === undefined ? {} : { retentionPolicy: input.task.payload.retentionPolicy }),
      ...(input.task.payload.modelRef === undefined ? {} : { modelRef: input.task.payload.modelRef })
    });
  } catch (error) {
    if (error instanceof AgentChatTranscriptImportRepositoryError) {
      // E5: summary provider/guard failures stay retryable (BullMQ backoff) — the import wrote
      // zero rows, so a later attempt regenerates cleanly.
      if (error.code === "CHAT_SUMMARY_GENERATION_FAILED" || error.code === "CHAT_SUMMARY_COPY_REJECTED") {
        throw error;
      }
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}
