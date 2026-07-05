// Registered schemas for source normalization, speaker binding, role classification, and workflow trace surfaces.
import type { ProviderResponseSchemaEntry } from "../types";
import { booleanSchema, readinessOutputSchema, schemaEntry, sourceDocumentOnlyInputSchema, stringSchema } from "./json-schema-builders";

export const sourceWorkflowSchemas = [
  schemaEntry("source.normalize.v1", "schema.source.normalize.input.v1", "input", "provider-surface.normalizeConversationSourceInput", sourceDocumentOnlyInputSchema()),
  schemaEntry("source.normalize.v1", "schema.source.normalize.output.v1", "output", "provider-surface.normalizeConversationSourceOutput", readinessOutputSchema("normalized")),
  schemaEntry(
    "source.speaker_binding.readiness.v1",
    "schema.source.speaker_binding.readiness.input.v1",
    "input",
    "provider-surface.bindSourceSpeakersInput",
    sourceDocumentOnlyInputSchema()
  ),
  schemaEntry(
    "source.speaker_binding.readiness.v1",
    "schema.source.speaker_binding.readiness.output.v1",
    "output",
    "provider-surface.bindingReadinessOutput",
    readinessOutputSchema("bindingsReady")
  ),
  schemaEntry("role.participation.classify.v1", "schema.role.participation.classify.input.v1", "input", "provider-surface.classifyRoleParticipationInput", {
    type: "object",
    required: ["workspaceId"],
    properties: {
      workspaceId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("role.participation.classify.v1", "schema.role.participation.classify.output.v1", "output", "provider-surface.roleClassResultOutput", {
    type: "object",
    required: ["roleClassSummary"],
    properties: {
      roleClassSummary: stringSchema()
    },
    additionalProperties: false
  })
] as const satisfies readonly ProviderResponseSchemaEntry[];

export const workflowTraceWriteSchemas = [
  schemaEntry("workflow.trace.write.v1", "schema.workflow.trace.write.input.v1", "input", "provider-surface.writeTraceInput", {
    type: "object",
    required: ["scope", "scopeId", "summary"],
    properties: {
      scope: stringSchema(),
      scopeId: stringSchema(),
      summary: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("workflow.trace.write.v1", "schema.workflow.trace.write.output.v1", "output", "provider-surface.traceWriteResultOutput", {
    type: "object",
    required: ["traceWritten"],
    properties: {
      traceWritten: booleanSchema()
    },
    additionalProperties: false
  })
] as const satisfies readonly ProviderResponseSchemaEntry[];
