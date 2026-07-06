// Registered schemas for the Persona Chat history tool pair (ADR-017 tool surface v2): the episode
// header list (list_history_sessions, current session excluded by the runtime context; summary only
// gains values from the E5 import/沉淀 flows) and the paged message read (get_history_messages).
import type { ProviderResponseSchemaEntry } from "../types";
import { profileBlockOutputSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const chatHistorySchemas = [
  schemaEntry(
    "persona.chat_sessions.list.v1",
    "schema.persona.chat_sessions.list.input.v1",
    "input",
    "@persona-memory/contracts.listHistorySessionsInputSchema",
    {
      type: "object",
      required: ["workspaceId", "targetRoleId"],
      properties: {
        workspaceId: stringSchema(),
        targetRoleId: stringSchema()
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "persona.chat_sessions.list.v1",
    "schema.persona.chat_sessions.list.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  ),
  schemaEntry(
    "persona.chat_messages.read.v1",
    "schema.persona.chat_messages.read.input.v1",
    "input",
    "@persona-memory/contracts.getHistoryMessagesInputSchema",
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
    "persona.chat_messages.read.v1",
    "schema.persona.chat_messages.read.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];
