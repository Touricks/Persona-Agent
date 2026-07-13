// Worker handler for explicit Agent Chat transcript import tasks.
import type { AgentChatTranscriptImportResult } from "@persona-memory/contracts";
import type { QueueTask } from "@persona-memory/contracts/queue";
import { AgentChatTranscriptImportRepository, AgentChatTranscriptImportRepositoryError } from "@persona-memory/db";
import { WorkerFinalInvariantError, WorkerFinalValidationError } from "./errors";
import { runWithWorkspaceModelCallContext } from "./provider-call-context";

export interface HandleAgentChatTranscriptImportTaskInput {
  repository: AgentChatTranscriptImportRepository;
  task: QueueTask;
}

// Handles chat-transcript-import queue tasks by delegating durable writes to the repository.
export async function handleAgentChatTranscriptImportTask(
  input: HandleAgentChatTranscriptImportTaskInput
): Promise<AgentChatTranscriptImportResult> {
  const task = input.task;
  if (task.jobName !== "import_agent_chat_transcript") {
    throw new WorkerFinalValidationError(`Unsupported chat transcript import job '${task.jobName}'.`);
  }
  const payload = task.payload;

  try {
    return await runWithWorkspaceModelCallContext(
      {
        workspaceId: payload.workspaceId,
        origin: { kind: "chat_session.summarize", sessionId: payload.sessionId }
      },
      () =>
        input.repository.importAgentChatTranscript({
          workspaceId: payload.workspaceId,
          sessionId: payload.sessionId,
          sourceDocumentId: payload.sourceDocumentId,
          allowedUpdateOwnerRoleId: payload.allowedUpdateOwnerRoleId,
          policyVersion: payload.policyVersion,
          promptVersion: payload.promptVersion,
          ...(payload.retentionPolicy === undefined ? {} : { retentionPolicy: payload.retentionPolicy }),
          ...(payload.modelRef === undefined ? {} : { modelRef: payload.modelRef })
        })
    );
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
