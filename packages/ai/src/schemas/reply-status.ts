// Registered schemas for the policy-owned Persona Chat reply-status assessment surface.
import type { JsonSchemaObject, ProviderResponseSchemaEntry } from "../types";
import { profileSectionValues, replyReasonCodeValues, replyStatusValues } from "../types";
import { arraySchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const replyStatusSchemas = [
  schemaEntry(
    "persona.reply_status.assess.v1",
    "schema.persona.reply_status.assess.input.v1",
    "input",
    "@persona-memory/contracts.assessPersonaReplyStatusInputSchema",
    {
      type: "object",
      required: [
        "workspaceId",
        "sessionId",
        "userMessageId",
        "resolvedRoleIds",
        "retrievedProfileBlockIds",
        "questionOrMessage",
        "ambiguitySignals",
        "missingProfileSignals"
      ],
      properties: {
        workspaceId: stringSchema(),
        sessionId: stringSchema(),
        userMessageId: stringSchema(),
        resolvedRoleIds: arraySchema(stringSchema()),
        retrievedProfileBlockIds: arraySchema(stringSchema()),
        questionOrMessage: stringSchema(),
        ambiguitySignals: arraySchema(stringSchema()),
        missingProfileSignals: arraySchema(stringSchema()),
        emptySections: arraySchema(enumSchema(profileSectionValues))
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "persona.reply_status.assess.v1",
    "schema.persona.reply_status.assess.output.v1",
    "output",
    "@persona-memory/contracts.replyStatusDecisionSchema",
    replyStatusDecisionSchema()
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];

// Builds the reply-status decision tool output schema body.
function replyStatusDecisionSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["status", "reasonCode", "signalSource", "profileBlockIds"],
    properties: {
      status: enumSchema(replyStatusValues),
      reasonCode: enumSchema(replyReasonCodeValues),
      signalSource: enumSchema(["model", "regex_fallback"]),
      profileBlockIds: arraySchema(stringSchema()),
      clarificationSlot: enumSchema(["target_role", "counterpart_role", "topic"]),
      shortBoundaryNote: stringSchema(),
      emptySections: arraySchema(enumSchema(profileSectionValues))
    },
    additionalProperties: false
  };
}
