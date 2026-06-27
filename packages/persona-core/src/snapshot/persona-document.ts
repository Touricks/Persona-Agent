import { personaDocumentSchema, type PersonaDocument, type PersonaRepositoryCommit, type PersonaSnapshot } from "@persona-agent/contracts";

export interface AssemblePersonaDocumentInput {
  commit: PersonaRepositoryCommit;
  snapshot: PersonaSnapshot;
  generatedAt: string;
}

export function assemblePersonaDocument(input: AssemblePersonaDocumentInput): PersonaDocument {
  if (input.snapshot.workspaceId !== input.commit.workspaceId) {
    throw new Error("PersonaDocument snapshot workspace must match commit workspace.");
  }
  if (input.snapshot.commitId !== input.commit.id) {
    throw new Error("PersonaDocument snapshot commit must match requested commit.");
  }
  const referencedSnapshot = input.commit.snapshotRefs.find(
    (ref) => ref.personId === input.snapshot.personId && ref.snapshotId === input.snapshot.id
  );
  if (!referencedSnapshot) {
    throw new Error("PersonaDocument snapshot must be listed in commit snapshot refs.");
  }

  return personaDocumentSchema.parse({
    workspaceId: input.snapshot.workspaceId,
    personId: input.snapshot.personId,
    personaCommitId: input.commit.id,
    commitNumber: input.commit.commitNumber,
    coreProfile: input.snapshot.coreProfile,
    dialogueProfile: input.snapshot.dialogueProfile,
    decisionProfile: input.snapshot.decisionProfile,
    relationshipMemories: input.snapshot.relationshipMemories,
    topicMemories: input.snapshot.topicMemories,
    evidenceGaps: input.snapshot.evidenceGaps,
    dynamicContext: input.snapshot.dynamicContext ?? [],
    generatedAt: input.generatedAt
  });
}
