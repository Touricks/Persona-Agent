// Registered schemas for the Persona Chat read-only memory tool surfaces (ADR-017 tool surface v2:
// three unified search_*_memory tools with {optional object key, mandatory query} inputs and the
// single {profileBlock} output convention; role/dialogue direct reads left the tool surface).
import type { ProviderResponseSchemaEntry } from "../types";
import { profileBlockOutputSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const profileReadSchemas = [
  schemaEntry("profile.read.workspace_roles.v1", "schema.profile.read.workspace_roles.input.v1", "input", "provider-surface.listWorkspaceRolesInput", {
    type: "object",
    required: ["workspaceId"],
    properties: {
      workspaceId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.workspace_roles.v1", "schema.profile.read.workspace_roles.output.v1", "output", "@persona-memory/contracts.profileReadToolOutputSchema", {
    type: "object",
    required: ["profileBlock"],
    properties: {
      profileBlock: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry(
    "profile.search.relationship_memory.v1",
    "schema.profile.search.relationship_memory.input.v1",
    "input",
    "@persona-memory/contracts.searchRelationshipMemoryInputSchema",
    {
      type: "object",
      required: ["workspaceId", "roleId", "query"],
      properties: {
        workspaceId: stringSchema(),
        roleId: stringSchema(),
        personaCommitId: stringSchema(),
        counterpartRoleId: stringSchema(),
        query: stringSchema()
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "profile.search.relationship_memory.v1",
    "schema.profile.search.relationship_memory.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  ),
  schemaEntry(
    "profile.search.topic_memory.v1",
    "schema.profile.search.topic_memory.input.v1",
    "input",
    "@persona-memory/contracts.searchTopicMemoryInputSchema",
    {
      type: "object",
      required: ["workspaceId", "roleId", "query"],
      properties: {
        workspaceId: stringSchema(),
        roleId: stringSchema(),
        personaCommitId: stringSchema(),
        topicKey: stringSchema(),
        query: stringSchema()
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "profile.search.topic_memory.v1",
    "schema.profile.search.topic_memory.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  ),
  schemaEntry(
    "profile.search.decision_memory.v1",
    "schema.profile.search.decision_memory.input.v1",
    "input",
    "@persona-memory/contracts.searchDecisionMemoryInputSchema",
    {
      type: "object",
      required: ["workspaceId", "roleId", "query"],
      properties: {
        workspaceId: stringSchema(),
        roleId: stringSchema(),
        personaCommitId: stringSchema(),
        subject: stringSchema(),
        query: stringSchema()
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "profile.search.decision_memory.v1",
    "schema.profile.search.decision_memory.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];
