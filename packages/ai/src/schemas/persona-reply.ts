// Registered schemas for the Persona Chat final reply provider surface, including the model-facing output.
import type { JsonSchemaObject, ProviderResponseSchemaEntry } from "../types";
import { replyStatusValues } from "../types";
import { arraySchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const personaReplySchemas = [
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.input.v1",
    "input",
    "@persona-memory/contracts.personaReplyGenerateInputSchema",
    {
      type: "object",
      required: ["lockedReplyStatus", "profileBlocks", "userMessage"],
      properties: {
        lockedReplyStatus: enumSchema(replyStatusValues),
        profileBlocks: arraySchema(stringSchema()),
        userMessage: stringSchema()
      },
      additionalProperties: false
    },
    true
  ),
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.input.v2",
    "input",
    "@persona-memory/contracts.personaReplyGenerateInputSchema",
    personaReplyGenerateInputV2JsonSchema(),
    true
  ),
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.input.v3",
    "input",
    "@persona-memory/contracts.personaReplyGenerateInputSchema",
    personaReplyGenerateInputV3JsonSchema(),
    true
  ),
  schemaEntry(
    "persona.reply.generate.v1",
    "schema.persona.reply.generate.output.v1",
    "provider_response",
    "@persona-memory/contracts.personaChatFinalOutputSchema",
    personaChatFinalOutputSchema(),
    true
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];

// Builds the v2 final-reply input schema that includes bounded chat history blocks.
function personaReplyGenerateInputV2JsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["lockedReplyStatus", "profileBlocks", "historyBlocks", "userMessage"],
    properties: {
      lockedReplyStatus: enumSchema(replyStatusValues),
      profileBlocks: arraySchema(stringSchema()),
      historyBlocks: { type: "array", items: stringSchema(), maxItems: 20 },
      userMessage: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds the v3 final-reply input schema (ADR-017 Voice-Core): the optional personaIdentity string
// is the always-on identity supply; the provider moves it into the system position, so the
// model-visible user payload stays v2-shaped while the request contract carries the field.
function personaReplyGenerateInputV3JsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["lockedReplyStatus", "profileBlocks", "historyBlocks", "userMessage"],
    properties: {
      lockedReplyStatus: enumSchema(replyStatusValues),
      profileBlocks: arraySchema(stringSchema()),
      historyBlocks: { type: "array", items: stringSchema(), maxItems: 20 },
      userMessage: stringSchema(),
      personaIdentity: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds the final reply provider response schema body.
function personaChatFinalOutputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["messageText"],
    properties: {
      messageText: stringSchema(),
      optionalActionHint: enumSchema(["ask_user_to_clarify", "suggest_more_conversation_import"])
    },
    additionalProperties: false
  };
}
