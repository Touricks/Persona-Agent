// Registered schemas for persona version save and persona head update workflow surfaces.
import type { ProviderResponseSchemaEntry } from "../types";
import { booleanSchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const personaVersionSaveSchemas = [
  schemaEntry("persona.version.save.v1", "schema.persona.version.save.input.v1", "input", "provider-surface.personaVersionSaveInput", {
    type: "object",
    required: ["profileBuildRunId", "targetRoleId", "idempotencyKey"],
    properties: {
      profileBuildRunId: stringSchema(),
      targetRoleId: stringSchema(),
      idempotencyKey: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("persona.version.save.v1", "schema.persona.version.save.output.v1", "output", "@persona-memory/contracts.personaVersionCommitSchema", {
    type: "object",
    required: ["commitId", "documentHash", "changed"],
    properties: {
      commitId: stringSchema(),
      documentHash: stringSchema(),
      changed: booleanSchema()
    },
    additionalProperties: false
  })
] as const satisfies readonly ProviderResponseSchemaEntry[];

export const personaHeadUpdateSchemas = [
  schemaEntry("persona.head.update.v1", "schema.persona.head.update.input.v1", "input", "provider-surface.updatePersonaHeadInput", {
    type: "object",
    required: ["targetRoleId", "commitId", "reason", "idempotencyKey"],
    properties: {
      targetRoleId: stringSchema(),
      commitId: stringSchema(),
      reason: enumSchema(["profile_merge_finalize"]),
      idempotencyKey: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("persona.head.update.v1", "schema.persona.head.update.output.v1", "output", "@persona-memory/contracts.personaHeadSchema", {
    type: "object",
    required: ["activeCommitId", "headUpdated"],
    properties: {
      activeCommitId: stringSchema(),
      headUpdated: booleanSchema()
    },
    additionalProperties: false
  })
] as const satisfies readonly ProviderResponseSchemaEntry[];
