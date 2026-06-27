import type { CoreProfile, DecisionProfile, DialogueProfile } from "@persona-agent/contracts";

const generatedAt = "2026-06-27T00:00:00.000Z";

export function coreProfileSeed(personId: string): CoreProfile {
  return {
    id: `core_${personId}`,
    workspaceId: "ws_test",
    personId,
    snapshotId: "snap_seed",
    identityFacts: [],
    valueSystem: {},
    generatedAt
  };
}

export function emptyDialogueProfile(personId: string): DialogueProfile {
  return {
    personId,
    snapshotId: "snap_seed",
    patterns: {},
    generatedAt
  };
}

export function emptyDecisionProfile(personId: string): DecisionProfile {
  return {
    personId,
    snapshotId: "snap_seed",
    patterns: {},
    generatedAt
  };
}
