import type { NewWorkspaceRow, WorkspaceRow } from "../schema/workspaces.js";

export * from "./answer-repository.js";
export * from "./evidence-repository.js";
export * from "./identity-repository.js";
export * from "./import-repository.js";
export * from "./persona-repository.js";
export * from "./postgres-persona-repository.js";
export * from "./postgres-evidence-repository.js";
export * from "./postgres-import-repository.js";
export * from "./postgres-queue-outbox-repository.js";
export * from "./queue-outbox-repository.js";

export const repositoryNames = [
  "workspaceRepository",
  "importRepository",
  "identityRepository",
  "evidenceRepository",
  "personaRepository",
  "answerRepository"
] as const;

export interface WorkspaceRepository {
  create(input: NewWorkspaceRow): Promise<WorkspaceRow>;
  getById(id: string): Promise<WorkspaceRow | null>;
}
