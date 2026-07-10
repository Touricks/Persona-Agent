// Worker handler for queued Persona Chat response generation tasks.
import { generatePersonaChatReplyTaskSchema, type QueueTask } from "@persona-memory/contracts/queue";
import { PersonaChatTraceRepositoryError } from "@persona-memory/db";
import type { PersonaChatOrchestratorResult } from "@persona-memory/deepagent-runtime";
import { WorkerFinalInvariantError, WorkerFinalValidationError, WorkerProviderError } from "./errors";
import { PersonaChatReplyProviderError } from "./persona-chat-reply-provider";
import { runWithProviderCallContext } from "./provider-call-context";

export interface ChatResponseOrchestrator {
  generateReply(input: { workspaceId: string; sessionId: string; userMessageId: string }): Promise<PersonaChatOrchestratorResult>;
}

export interface HandleChatResponseTaskInput {
  orchestrator: ChatResponseOrchestrator;
  task: QueueTask;
}

// Handles chat-response queue tasks by delegating durable orchestration to PersonaChatOrchestrator.
export async function handleChatResponseTask(input: HandleChatResponseTaskInput): Promise<PersonaChatOrchestratorResult> {
  try {
    const task = generatePersonaChatReplyTaskSchema.parse(input.task);

    // 087-A A2: wrap the whole reply generation in the provider-call context so the shared AI client's
    // trace hook can attribute every provider call (each retrieval loop round + the final reply) to this
    // Persona Chat turn. The wrap is attribution-only and never alters orchestration behavior.
    return await runWithProviderCallContext(
      {
        workspaceId: task.payload.workspaceId,
        sessionId: task.payload.sessionId,
        userMessageId: task.payload.userMessageId
      },
      () =>
        input.orchestrator.generateReply({
          workspaceId: task.payload.workspaceId,
          sessionId: task.payload.sessionId,
          userMessageId: task.payload.userMessageId
        })
    );
  } catch (error) {
    if (error instanceof PersonaChatReplyProviderError) {
      if (error.retryable) {
        throw new WorkerProviderError(error.message);
      }

      throw new WorkerFinalValidationError(error.message);
    }
    if (error instanceof PersonaChatTraceRepositoryError) {
      if (error.code === "REPLY_STATUS_MISMATCH" || error.code === "REPLY_STATUS_TOOLCALL_MISSING") {
        throw new WorkerFinalInvariantError(error.message);
      }

      throw new WorkerFinalValidationError(error.message);
    }
    if (error instanceof Error && error.name === "ZodError") {
      throw new WorkerFinalValidationError(error.message);
    }
    if (error instanceof Error && error.message.includes("must not claim to be the real person")) {
      throw new WorkerFinalInvariantError(error.message);
    }

    throw error;
  }
}
