// Registered schemas for the Persona Chat read-only profile block tool surfaces.
import type { ProviderResponseSchemaEntry } from "../types";
import { enumSchema, profileBlockOutputSchema, schemaEntry, stringSchema } from "./json-schema-builders";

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
  schemaEntry("profile.read.role_block.v1", "schema.profile.read.role_block.input.v1", "input", "provider-surface.getRoleProfileBlockInput", {
    type: "object",
    required: ["workspaceId", "roleId", "section"],
    properties: {
      workspaceId: stringSchema(),
      roleId: stringSchema(),
      personaCommitId: stringSchema(),
      section: enumSchema(["role_profile", "dialogue_style", "decision_action"])
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.role_block.v1", "schema.profile.read.role_block.output.v1", "output", "@persona-memory/contracts.profileReadToolOutputSchema", profileBlockOutputSchema()),
  schemaEntry(
    "profile.read.relationship_block.v1",
    "schema.profile.read.relationship_block.input.v1",
    "input",
    "provider-surface.getRelationshipProfileBlockInput",
    {
      type: "object",
      required: ["workspaceId", "ownerRoleId", "counterpartRoleId"],
      properties: {
        workspaceId: stringSchema(),
        ownerRoleId: stringSchema(),
        counterpartRoleId: stringSchema(),
        personaCommitId: stringSchema()
      },
      additionalProperties: false
    }
  ),
  schemaEntry(
    "profile.read.relationship_block.v1",
    "schema.profile.read.relationship_block.output.v1",
    "output",
    "@persona-memory/contracts.profileReadToolOutputSchema",
    profileBlockOutputSchema()
  ),
  schemaEntry("profile.read.topic_block.v1", "schema.profile.read.topic_block.input.v1", "input", "provider-surface.searchTopicProfileBlockInput", {
    type: "object",
    required: ["workspaceId", "roleId", "topicHint"],
    properties: {
      workspaceId: stringSchema(),
      roleId: stringSchema(),
      topicHint: stringSchema(),
      personaCommitId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.read.topic_block.v1", "schema.profile.read.topic_block.output.v1", "output", "@persona-memory/contracts.profileReadToolOutputSchema", profileBlockOutputSchema())
] as const satisfies readonly ProviderResponseSchemaEntry[];
