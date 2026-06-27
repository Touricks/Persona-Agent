import {
  personaDocumentBuildJobPayloadSchema,
  type PersonaDocument,
  type PersonaDocumentBuildJobPayload,
  type PersonaRepositoryCommit,
  type PersonaSnapshot
} from "@persona-agent/contracts";
import { assemblePersonaDocument } from "@persona-agent/persona-core";

export interface PersonaDocumentBuildDependencies {
  loadCommit(payload: PersonaDocumentBuildJobPayload): Promise<PersonaRepositoryCommit>;
  loadSnapshot(payload: PersonaDocumentBuildJobPayload): Promise<PersonaSnapshot>;
  savePersonaDocument(document: PersonaDocument): Promise<void>;
  now(): string;
}

export async function runPersonaDocumentBuildJob(
  payload: unknown,
  dependencies: PersonaDocumentBuildDependencies
): Promise<PersonaDocument> {
  const parsedPayload = personaDocumentBuildJobPayloadSchema.parse(payload);
  const [commit, snapshot] = await Promise.all([
    dependencies.loadCommit(parsedPayload),
    dependencies.loadSnapshot(parsedPayload)
  ]);

  if (commit.id !== parsedPayload.personaCommitId) {
    throw new Error(`Commit ${parsedPayload.personaCommitId} is required for persona document build.`);
  }
  if (snapshot.personId !== parsedPayload.personId) {
    throw new Error(`Snapshot for ${parsedPayload.personId} is required for persona document build.`);
  }

  const document = assemblePersonaDocument({
    commit,
    snapshot,
    generatedAt: dependencies.now()
  });
  await dependencies.savePersonaDocument(document);
  return document;
}

export function createPersonaDocumentBuildHandler(dependencies: PersonaDocumentBuildDependencies) {
  return async function personaDocumentBuildHandler(payload: unknown): Promise<void> {
    await runPersonaDocumentBuildJob(payload, dependencies);
  };
}
