import { decisionProfileSchema, type DecisionProfile } from "@persona-agent/contracts";
import { aggregateNonCorePatterns, type AggregateNonCorePatternsInput } from "./non-core-patterns.js";

export type AggregateDecisionProfileInput = Omit<AggregateNonCorePatternsInput, "domain">;

export function aggregateDecisionProfile(input: AggregateDecisionProfileInput): DecisionProfile {
  return decisionProfileSchema.parse({
    personId: input.personId,
    snapshotId: input.snapshotId,
    patterns: aggregateNonCorePatterns({ ...input, domain: "decision" }),
    generatedAt: input.generatedAt
  });
}
