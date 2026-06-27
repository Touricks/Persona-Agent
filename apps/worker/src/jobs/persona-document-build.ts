import {
  personaDocumentBuildJobPayloadSchema,
  type PersonaDocument,
  type PersonaDocumentBuildJobPayload
} from "@persona-agent/contracts";

export interface PersonaDocumentBuildDependencies {
  loadPersonaDocument(payload: PersonaDocumentBuildJobPayload): Promise<PersonaDocument | null>;
}

export async function runPersonaDocumentBuildJob(
  payload: unknown,
  dependencies: PersonaDocumentBuildDependencies
): Promise<PersonaDocument> {
  const parsedPayload = personaDocumentBuildJobPayloadSchema.parse(payload);
  const document = await dependencies.loadPersonaDocument(parsedPayload);
  if (!document) {
    throw new Error(`Persisted PersonaDocument ${parsedPayload.personaCommitId}/${parsedPayload.personId} was not found.`);
  }

  return document;
}

export function createPersonaDocumentBuildHandler(dependencies: PersonaDocumentBuildDependencies) {
  return async function personaDocumentBuildHandler(payload: unknown): Promise<void> {
    await runPersonaDocumentBuildJob(payload, dependencies);
  };
}
