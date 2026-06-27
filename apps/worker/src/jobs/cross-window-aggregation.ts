import type { EvidenceRef, ObservationRecord, PersonaDomain } from "@persona-agent/contracts";
import {
  aggregateCoreProfile,
  aggregateDecisionProfile,
  aggregateDialogueProfile,
  aggregateRelationshipMemories,
  aggregateTopicMemories
} from "@persona-agent/persona-core";

export interface RunCrossWindowAggregationJobInput {
  workspaceId: string;
  personId: string;
  snapshotId: string;
  domain: PersonaDomain;
  observationRecords: ObservationRecord[];
  evidenceRefsById: Map<string, EvidenceRef>;
  generatedAt: string;
}

export function runCrossWindowAggregationJob(input: RunCrossWindowAggregationJobInput) {
  switch (input.domain) {
    case "core":
      return {
        domain: "core" as const,
        coreProfile: aggregateCoreProfile(input)
      };
    case "dialogue":
      return {
        domain: "dialogue" as const,
        dialogueProfile: aggregateDialogueProfile(input)
      };
    case "decision":
      return {
        domain: "decision" as const,
        decisionProfile: aggregateDecisionProfile(input)
      };
    case "relationship":
      return {
        domain: "relationship" as const,
        relationshipMemories: aggregateRelationshipMemories(input)
      };
    case "topic":
      return {
        domain: "topic" as const,
        topicMemories: aggregateTopicMemories(input)
      };
  }
}
