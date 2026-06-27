import type { ProviderJsonSchemaDefinition } from "../types.js";

export const personaAnswerOutputSchemaDefinition: ProviderJsonSchemaDefinition = {
  id: "persona_answer_output_v1",
  schemaName: "persona_answer_output_v1",
  schemaVersion: "persona_answer_output_v1",
  jsonSchema: {
    type: "object",
    properties: {
      answer: { type: "string" },
      boundaryNotes: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: ["answer", "boundaryNotes"],
    additionalProperties: false
  },
  runtimeParserRef: "@persona-agent/contracts/personaAnswerProviderOutputSchema"
};
