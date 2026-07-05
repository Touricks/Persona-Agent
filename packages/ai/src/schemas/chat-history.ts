// Registered schemas for the Persona Chat same-session history read surface.
import type { ProviderResponseSchemaEntry } from "../types";
import { profileBlockOutputSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const chatHistorySchemas = [
  schemaEntry(
    "persona.chat_history.read.v1",
    "schema.persona.chat_history.read.input.v1",
    "input",
    "@persona-memory/contracts.getChatHistoryBlockInputSchema",
    {
      type: "object",
      required: ["workspaceId", "sessionId"],
      properties: {
        workspaceId: stringSchema(),
        sessionId: stringSchema(),
        beforeMessageId: stringSchema(),
        limit: { type: "integer", minimum: 1, maximum: 50 }
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "persona.chat_history.read.v1",
    "schema.persona.chat_history.read.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];
