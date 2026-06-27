import {
  coreProfileSchema,
  decisionProfileSchema,
  dialogueProfileSchema,
  personaSnapshotSchema,
  relationshipMemorySchema,
  topicMemorySchema,
  type CoreProfile,
  type DecisionProfile,
  type DialogueProfile,
  type EvidenceGap,
  type PersonaSnapshot,
  type RelationshipMemory,
  type TopicMemory
} from "@persona-agent/contracts";

export interface PersonaSnapshotSeed {
  personId: CoreProfile["personId"];
  coreProfile: CoreProfile;
  dialogueProfile: DialogueProfile;
  decisionProfile: DecisionProfile;
  relationshipMemories: RelationshipMemory[];
  topicMemories: TopicMemory[];
  evidenceGaps: EvidenceGap[];
}

export interface BuildPersonaSnapshotInput {
  workspaceId: string;
  commitId: string;
  snapshotId: string;
  seed: PersonaSnapshotSeed;
  generatedAt: string;
}

export function buildPersonaSnapshot(input: BuildPersonaSnapshotInput): PersonaSnapshot {
  assertSeedPersonMatches(input.seed);

  return personaSnapshotSchema.parse({
    id: input.snapshotId,
    workspaceId: input.workspaceId,
    commitId: input.commitId,
    personId: input.seed.personId,
    coreProfile: rewriteCoreProfile(input),
    dialogueProfile: rewriteDialogueProfile(input),
    decisionProfile: rewriteDecisionProfile(input),
    relationshipMemories: input.seed.relationshipMemories.map((memory) =>
      relationshipMemorySchema.parse({
        ...memory,
        snapshotId: input.snapshotId,
        generatedAt: input.generatedAt
      })
    ),
    topicMemories: input.seed.topicMemories.map((memory) =>
      topicMemorySchema.parse({
        ...memory,
        snapshotId: input.snapshotId,
        generatedAt: input.generatedAt
      })
    ),
    evidenceGaps: input.seed.evidenceGaps,
    dynamicContext: [],
    generatedAt: input.generatedAt
  });
}

export function personaSnapshotToSeed(snapshot: PersonaSnapshot): PersonaSnapshotSeed {
  return {
    personId: snapshot.personId,
    coreProfile: snapshot.coreProfile,
    dialogueProfile: snapshot.dialogueProfile,
    decisionProfile: snapshot.decisionProfile,
    relationshipMemories: snapshot.relationshipMemories,
    topicMemories: snapshot.topicMemories,
    evidenceGaps: snapshot.evidenceGaps
  };
}

function assertSeedPersonMatches(seed: PersonaSnapshotSeed): void {
  if (
    seed.coreProfile.personId !== seed.personId ||
    seed.dialogueProfile.personId !== seed.personId ||
    seed.decisionProfile.personId !== seed.personId
  ) {
    throw new Error("PersonaSnapshot seed personId must match all supplied profile person ids.");
  }
}

function rewriteCoreProfile(input: BuildPersonaSnapshotInput): CoreProfile {
  return coreProfileSchema.parse({
    ...input.seed.coreProfile,
    id: `core_${input.snapshotId}_${input.seed.personId}`,
    workspaceId: input.workspaceId,
    personId: input.seed.personId,
    snapshotId: input.snapshotId,
    valueSystem: Object.fromEntries(
      Object.entries(input.seed.coreProfile.valueSystem).map(([key, patterns]) => [
        key,
        patterns.map((pattern) => ({
          ...pattern,
          workspaceId: input.workspaceId,
          personId: input.seed.personId,
          snapshotId: input.snapshotId,
          createdAt: input.generatedAt
        }))
      ])
    ),
    generatedAt: input.generatedAt
  });
}

function rewriteDialogueProfile(input: BuildPersonaSnapshotInput): DialogueProfile {
  return dialogueProfileSchema.parse({
    ...input.seed.dialogueProfile,
    personId: input.seed.personId,
    snapshotId: input.snapshotId,
    patterns: rewritePatternRecord(input, input.seed.dialogueProfile.patterns),
    generatedAt: input.generatedAt
  });
}

function rewriteDecisionProfile(input: BuildPersonaSnapshotInput): DecisionProfile {
  return decisionProfileSchema.parse({
    ...input.seed.decisionProfile,
    personId: input.seed.personId,
    snapshotId: input.snapshotId,
    patterns: rewritePatternRecord(input, input.seed.decisionProfile.patterns),
    generatedAt: input.generatedAt
  });
}

function rewritePatternRecord(
  input: BuildPersonaSnapshotInput,
  patterns: DialogueProfile["patterns"] | DecisionProfile["patterns"]
) {
  return Object.fromEntries(
    Object.entries(patterns).map(([key, values]) => [
      key,
      values.map((pattern) => ({
        ...pattern,
        workspaceId: input.workspaceId,
        personId: input.seed.personId,
        snapshotId: input.snapshotId,
        createdAt: input.generatedAt
      }))
    ])
  );
}
