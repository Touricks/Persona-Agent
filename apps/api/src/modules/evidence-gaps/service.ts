import type { BrandedId, ListEvidenceGapsResponse } from "@persona-agent/contracts";
import { listEvidenceGapsResponseSchema, workspaceIdSchema } from "@persona-agent/contracts";
import { InMemoryEvidenceGapRepository, type EvidenceGapRepository } from "@persona-agent/db";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface EvidenceGapService {
  list(workspaceId: string): Promise<ListEvidenceGapsResponse>;
}

export function createEvidenceGapService(options: { evidenceGaps?: EvidenceGapRepository } = {}): EvidenceGapService {
  const evidenceGaps = options.evidenceGaps ?? new InMemoryEvidenceGapRepository();

  return {
    async list(workspaceId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const gaps = await evidenceGaps.listForWorkspace(parsedWorkspaceId);
      return listEvidenceGapsResponseSchema.parse({
        workspaceId: parsedWorkspaceId,
        gaps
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
