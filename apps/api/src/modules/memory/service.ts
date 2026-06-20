import type { BrandedId } from "@persona-agent/contracts";
import { memoryDocumentResponseSchema, workspaceIdSchema } from "@persona-agent/contracts";
import { InMemoryMemoryRepository, type MemoryRepository } from "@persona-agent/db";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface MemoryDocumentService {
  getDocument(workspaceId: string): Promise<unknown>;
}

export function createMemoryDocumentService(options: { memory?: MemoryRepository } = {}): MemoryDocumentService {
  const memory = options.memory ?? new InMemoryMemoryRepository();

  return {
    async getDocument(workspaceId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const current = await memory.getCurrent(parsedWorkspaceId);
      return memoryDocumentResponseSchema.parse({
        workflowStatus: current.version ? "memory_ready" : "memory_failed",
        document: current.document,
        version: current.version,
        entries: current.entries,
        indexerMode: "noop"
      });
    }
  };
}

function parseWorkspaceId(workspaceId: string): BrandedId<"ws"> {
  const parsed = workspaceIdSchema.safeParse(workspaceId);
  if (!parsed.success) {
    throw new WorkspaceServiceError("invalid_request", "Workspace id must be a ws_ prefixed id.", 400, "revise_input");
  }
  return parsed.data;
}
