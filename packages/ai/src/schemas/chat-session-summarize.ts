// Registered model-facing schemas for the Persona Chat session summary provider surface (E5-1): a
// closed conversation-input contract (display name, created time, optional title, speaker-tagged
// messages) and a single-field {summary} output the model authors.
import type { JsonSchemaObject, ProviderResponseSchemaEntry } from "../types";
import { arraySchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const chatSessionSummarizeSchemas = [
  schemaEntry(
    "persona.chat_session.summarize.v1",
    "schema.persona.chat_session.summarize.input.v1",
    "input",
    "provider-surface.chatSessionSummarizeInput",
    chatSessionSummarizeInputSchema(),
    true
  ),
  schemaEntry(
    "persona.chat_session.summarize.v1",
    "schema.persona.chat_session.summarize.output.v1",
    "provider_response",
    "provider-surface.chatSessionSummarizeOutput",
    chatSessionSummarizeOutputSchema(),
    true
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];

// Builds the closed conversation input schema: target display name, session created time, optional
// title, and the ordered message list where each entry is tagged as user or persona.
function chatSessionSummarizeInputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["targetRoleDisplayName", "sessionCreatedAt", "messages"],
    properties: {
      targetRoleDisplayName: stringSchema(),
      sessionCreatedAt: stringSchema(),
      sessionTitle: stringSchema(),
      messages: arraySchema({
        type: "object",
        required: ["speaker", "text"],
        properties: {
          speaker: enumSchema(["user", "persona"]),
          text: stringSchema()
        },
        additionalProperties: false
      })
    },
    additionalProperties: false
  };
}

// Builds the single-field summary output contract carrying the paraphrased scene paragraph.
function chatSessionSummarizeOutputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["summary"],
    properties: {
      summary: { type: "string", minLength: 1 }
    },
    additionalProperties: false
  };
}
