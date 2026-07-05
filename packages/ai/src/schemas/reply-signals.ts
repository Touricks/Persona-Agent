// Registered schemas for the bounded Persona Chat reply-signal emission policy tool.
import type { JsonSchemaObject, ProviderResponseSchemaEntry } from "../types";
import { schemaEntry } from "./json-schema-builders";

export const replySignalsSchemas = [
  schemaEntry(
    "persona.reply_signals.emit.v1",
    "schema.persona.reply_signals.emit.input.v1",
    "input",
    "@persona-memory/contracts.personaReplySignalsSchema",
    personaReplySignalsJsonSchema(),
    true
  ),
  schemaEntry(
    "persona.reply_signals.emit.v1",
    "schema.persona.reply_signals.emit.output.v1",
    "output",
    "@persona-memory/contracts.personaReplySignalsSchema",
    personaReplySignalsJsonSchema()
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];

// Builds the bounded reply-signal policy-tool schema body.
function personaReplySignalsJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["ambiguitySignals", "missingProfileSignals", "topicHint"],
    properties: {
      ambiguitySignals: { type: "array", items: { type: "string", minLength: 1, maxLength: 240 }, maxItems: 10 },
      missingProfileSignals: { type: "array", items: { type: "string", minLength: 1, maxLength: 240 }, maxItems: 10 },
      topicHint: { anyOf: [{ type: "string", minLength: 1, maxLength: 120 }, { type: "null" }] }
    },
    additionalProperties: false
  };
}
