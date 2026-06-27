import { dialogueProfileSchema, type DialogueProfile } from "@persona-agent/contracts";
import { aggregateNonCorePatterns, type AggregateNonCorePatternsInput } from "./non-core-patterns.js";

export type AggregateDialogueProfileInput = Omit<AggregateNonCorePatternsInput, "domain">;

export function aggregateDialogueProfile(input: AggregateDialogueProfileInput): DialogueProfile {
  return dialogueProfileSchema.parse({
    personId: input.personId,
    snapshotId: input.snapshotId,
    patterns: aggregateNonCorePatterns({ ...input, domain: "dialogue" }),
    generatedAt: input.generatedAt
  });
}
