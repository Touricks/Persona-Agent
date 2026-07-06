// Registered schemas for the explicit agent chat transcript import workflow surface.
import type { ProviderResponseSchemaEntry } from "../types";
import { arraySchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const agentChatImportSchemas = [
  schemaEntry("agent_chat.import.v1", "schema.agent_chat.import.input.v1", "input", "@persona-memory/contracts.importAgentChatTranscriptPayloadSchema", {
    type: "object",
    required: ["workspaceId", "sessionId", "sourceDocumentId", "allowedUpdateOwnerRoleId", "policyVersion", "promptVersion"],
    properties: {
      workspaceId: stringSchema(),
      sessionId: stringSchema(),
      sourceDocumentId: stringSchema(),
      allowedUpdateOwnerRoleId: stringSchema(),
      retentionPolicy: enumSchema(["discard_after_successful_merge"]),
      policyVersion: stringSchema(),
      promptVersion: stringSchema(),
      modelRef: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("agent_chat.import.v1", "schema.agent_chat.import.output.v1", "output", "@persona-memory/contracts.agentChatTranscriptImportResultSchema", {
    type: "object",
    required: ["sourceDocument", "profileBuild", "importPolicy"],
    properties: {
      sourceDocument: {
        type: "object",
        required: ["id", "sourceKind"],
        properties: {
          id: stringSchema(),
          sourceKind: enumSchema(["agent_chat_transcript"])
        },
        additionalProperties: true
      },
      profileBuild: {
        type: "object",
        required: ["run", "outbox"],
        properties: {
          run: {
            type: "object",
            required: ["id", "targetRoleIds", "contextRoleIds", "status"],
            properties: {
              id: stringSchema(),
              targetRoleIds: arraySchema(stringSchema()),
              contextRoleIds: arraySchema(stringSchema()),
              status: stringSchema()
            },
            additionalProperties: true
          },
          outbox: {
            type: "object",
            required: ["id", "queueName", "jobName", "jobId"],
            properties: {
              id: stringSchema(),
              queueName: enumSchema(["profile-build"]),
              jobName: enumSchema(["start_profile_build"]),
              jobId: stringSchema()
            },
            additionalProperties: true
          }
        },
        additionalProperties: true
      },
      importPolicy: enumSchema(["user_messages_only_with_agent_context"]),
      sessionSummary: stringSchema()
    },
    additionalProperties: false
  })
] as const satisfies readonly ProviderResponseSchemaEntry[];
