import type { BrandedId, LearnedPatternSummary } from "@persona-agent/contracts";
import { workspaceIdSchema } from "@persona-agent/contracts";
import { InMemoryAttitudeCardRepository, type AttitudeCardRepository } from "@persona-agent/db";
import { buildLearnedPatternSummary } from "@persona-agent/persona-core";

import { WorkspaceServiceError } from "../workspaces/service.js";

export interface LearnedPatternService {
  getSummary(workspaceId: string): Promise<LearnedPatternSummary>;
}

export interface LearnedPatternServiceOptions {
  attitudeCards?: AttitudeCardRepository;
}

export function createLearnedPatternService(options: LearnedPatternServiceOptions = {}): LearnedPatternService {
  const attitudeCards = options.attitudeCards ?? new InMemoryAttitudeCardRepository();

  return {
    async getSummary(workspaceId: string) {
      const parsedWorkspaceId = parseWorkspaceId(workspaceId);
      const cards = await attitudeCards.listCards(parsedWorkspaceId);
      const evidenceSpans = await attitudeCards.listEvidenceSpans(parsedWorkspaceId);
      return buildLearnedPatternSummary({
        workspaceId: parsedWorkspaceId,
        cards,
        evidenceSpans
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
