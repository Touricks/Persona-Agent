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

export interface SavePersonaCommitInput {
  commit: NewPersonaRepositoryCommitRow;
  snapshots: NewPersonaSnapshotRow[];
  head: NewPersonaHeadRow;
  documents: NewPersonaDocumentRow[];
}

export interface PersonaRepository {
  saveCommit(input: SavePersonaCommitInput): Promise<{
    commit: PersonaRepositoryCommitRow;
    snapshots: PersonaSnapshotRow[];
    head: PersonaHeadRow;
    documents: PersonaDocumentRow[];
  }>;
  getHead(workspaceId: string): Promise<PersonaHeadRow | null>;
  getCommit(workspaceId: string, commitId: string): Promise<PersonaRepositoryCommitRow | null>;
  listCommits(workspaceId: string): Promise<PersonaRepositoryCommitRow[]>;
  getSnapshot(workspaceId: string, commitId: string, personId: string): Promise<PersonaSnapshotRow | null>;
  getPersonaDocument(workspaceId: string, personId: string, commitId?: string): Promise<PersonaDocumentRow | null>;
}
