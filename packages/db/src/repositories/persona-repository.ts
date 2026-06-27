import type { PersonaDocument, PersonaHead, PersonaRepositoryCommit, PersonaSnapshot } from "@persona-agent/contracts";

export interface SavePersonaCommitInput {
  commit: PersonaRepositoryCommit;
  snapshots: PersonaSnapshot[];
  documents: PersonaDocument[];
  expectedParentCommitId: string | null;
}

export interface SavePersonaCommitResult {
  commit: PersonaRepositoryCommit;
  snapshots: PersonaSnapshot[];
  head: PersonaHead;
  documents: PersonaDocument[];
}

export interface PersonaRestoreSeed {
  targetCommit: PersonaRepositoryCommit;
  targetSnapshots: PersonaSnapshot[];
}

export interface PersonaRepository {
  saveCommitAtomic(input: SavePersonaCommitInput): Promise<SavePersonaCommitResult>;
  getHead(workspaceId: string): Promise<PersonaHead | null>;
  getCommit(workspaceId: string, commitId: string): Promise<PersonaRepositoryCommit | null>;
  listCommits(workspaceId: string): Promise<PersonaRepositoryCommit[]>;
  getSnapshot(workspaceId: string, commitId: string, personId: string): Promise<PersonaSnapshot | null>;
  listSnapshotsForCommit(workspaceId: string, commitId: string): Promise<PersonaSnapshot[]>;
  getDocument(workspaceId: string, personId: string, commitId: string): Promise<PersonaDocument | null>;
  getActiveDocument(workspaceId: string, personId: string): Promise<PersonaDocument | null>;
  restoreCommitSeed(workspaceId: string, targetCommitId: string): Promise<PersonaRestoreSeed>;
}
