import type {
  PersonaDocument,
  PersonaHead,
  PersonaRepositoryCommit,
  PersonaSnapshot
} from "@persona-agent/contracts";
import {
  personaDocumentSchema,
  personaHeadSchema,
  personaRepositoryCommitSchema,
  personaSnapshotSchema
} from "@persona-agent/contracts";
import type {
  NewPersonaDocumentRow,
  NewPersonaHeadRow,
  NewPersonaRepositoryCommitRow,
  NewPersonaSnapshotRow,
  PersonaDocumentRow,
  PersonaHeadRow,
  PersonaRepositoryCommitRow,
  PersonaSnapshotRow
} from "../schema/persona.js";

export function personaCommitToRow(commit: PersonaRepositoryCommit): NewPersonaRepositoryCommitRow {
  return {
    id: commit.id,
    workspaceId: commit.workspaceId,
    parentCommitId: commit.parentCommitId ?? null,
    commitNumber: commit.commitNumber,
    trigger: commit.trigger,
    commitHash: commit.commitHash,
    sourceManifest: commit.sourceManifest,
    pipelineManifest: commit.pipelineManifest,
    affectedPersonIds: commit.affectedPersonIds,
    snapshotRefs: commit.snapshotRefs,
    changeSummary: commit.changeSummary,
    createdAt: new Date(commit.createdAt)
  };
}

export function personaSnapshotToRow(snapshot: PersonaSnapshot): NewPersonaSnapshotRow {
  return {
    id: snapshot.id,
    workspaceId: snapshot.workspaceId,
    commitId: snapshot.commitId,
    personId: snapshot.personId,
    coreProfile: snapshot.coreProfile,
    dialogueProfile: snapshot.dialogueProfile,
    decisionProfile: snapshot.decisionProfile,
    relationshipMemories: snapshot.relationshipMemories,
    topicMemories: snapshot.topicMemories,
    evidenceGaps: snapshot.evidenceGaps,
    dynamicContext: snapshot.dynamicContext ?? [],
    generatedAt: new Date(snapshot.generatedAt)
  };
}

export function personaHeadToRow(head: PersonaHead): NewPersonaHeadRow {
  return {
    workspaceId: head.workspaceId,
    activeCommitId: head.activeCommitId ?? null,
    activeCommitNumber: head.activeCommitNumber ?? null,
    updatedAt: new Date(head.updatedAt)
  };
}

export function personaDocumentToRow(document: PersonaDocument): NewPersonaDocumentRow {
  return {
    id: personaDocumentRowId(document.workspaceId, document.personaCommitId, document.personId),
    workspaceId: document.workspaceId,
    personId: document.personId,
    personaCommitId: document.personaCommitId,
    commitNumber: document.commitNumber,
    coreProfile: document.coreProfile,
    dialogueProfile: document.dialogueProfile,
    decisionProfile: document.decisionProfile,
    relationshipMemories: document.relationshipMemories,
    topicMemories: document.topicMemories,
    evidenceGaps: document.evidenceGaps,
    dynamicContext: document.dynamicContext ?? [],
    generatedAt: new Date(document.generatedAt)
  };
}

export function personaCommitFromRow(row: PersonaRepositoryCommitRow): PersonaRepositoryCommit {
  return personaRepositoryCommitSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    parentCommitId: row.parentCommitId ?? undefined,
    commitNumber: row.commitNumber,
    trigger: row.trigger,
    commitHash: row.commitHash,
    sourceManifest: row.sourceManifest,
    pipelineManifest: row.pipelineManifest,
    affectedPersonIds: row.affectedPersonIds,
    snapshotRefs: row.snapshotRefs,
    changeSummary: row.changeSummary,
    createdAt: toIso(row.createdAt)
  });
}

export function personaSnapshotFromRow(row: PersonaSnapshotRow): PersonaSnapshot {
  return personaSnapshotSchema.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    commitId: row.commitId,
    personId: row.personId,
    coreProfile: row.coreProfile,
    dialogueProfile: row.dialogueProfile,
    decisionProfile: row.decisionProfile,
    relationshipMemories: row.relationshipMemories,
    topicMemories: row.topicMemories,
    evidenceGaps: row.evidenceGaps,
    dynamicContext: row.dynamicContext ?? [],
    generatedAt: toIso(row.generatedAt)
  });
}

export function personaHeadFromRow(row: PersonaHeadRow): PersonaHead {
  return personaHeadSchema.parse({
    workspaceId: row.workspaceId,
    activeCommitId: row.activeCommitId ?? undefined,
    activeCommitNumber: row.activeCommitNumber ?? undefined,
    updatedAt: toIso(row.updatedAt)
  });
}

export function personaDocumentFromRow(row: PersonaDocumentRow): PersonaDocument {
  return personaDocumentSchema.parse({
    workspaceId: row.workspaceId,
    personId: row.personId,
    personaCommitId: row.personaCommitId,
    commitNumber: row.commitNumber,
    coreProfile: row.coreProfile,
    dialogueProfile: row.dialogueProfile,
    decisionProfile: row.decisionProfile,
    relationshipMemories: row.relationshipMemories,
    topicMemories: row.topicMemories,
    evidenceGaps: row.evidenceGaps,
    dynamicContext: row.dynamicContext ?? [],
    generatedAt: toIso(row.generatedAt)
  });
}

export function personaDocumentRowId(workspaceId: string, commitId: string, personId: string): string {
  return `pdoc_${workspaceId}_${commitId}_${personId}`.replaceAll(/[^A-Za-z0-9_-]/g, "-");
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}
