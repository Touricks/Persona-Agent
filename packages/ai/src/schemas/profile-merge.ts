// Registered schemas for the backend-owned profile merge workflow surface and its LLM decision contract.
import type { JsonSchemaObject, ProviderResponseSchemaEntry } from "../types";
import { profileSectionValues } from "../types";
import { arraySchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

// ADR-019 v12: the three flat decision buckets are replaced by the single append-only
// decisionRecords subsection, and relationship gains the perceivedCounterpartView subsection.
const profileMergeSubsectionValues = [
  "identityFacts",
  "valuesAndMotivations",
  "preferencesAndBoundaries",
  "tonePatterns",
  "expressionPatterns",
  "repairAndBoundaryPatterns",
  "decisionRecords",
  "knownFactsAboutCounterpart",
  "interactionPatterns",
  "relationshipBoundaries",
  "perceivedCounterpartView",
  "stanceOrPreference",
  "ongoingThreads"
] as const;

const profileMergeActionValues = ["add", "merge_into", "duplicate", "conflict_keep_existing", "conflict_replace"] as const;

export const profileMergeSchemas = [
  schemaEntry("profile.merge.patch.v1", "schema.profile.merge.patch.input.v1", "input", "provider-surface.profileMergePatchInput", {
    type: "object",
    required: ["profileBuildRunId"],
    properties: {
      profileBuildRunId: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry("profile.merge.patch.v1", "schema.profile.merge.patch.output.v1", "output", "@persona-memory/contracts.profileMergePatchSchema", {
    type: "object",
    required: ["targetRoleId", "verifiedSignalIds", "sectionPatchRefs", "warnings"],
    properties: {
      targetRoleId: stringSchema(),
      verifiedSignalIds: arraySchema(stringSchema()),
      sectionPatchRefs: arraySchema(stringSchema()),
      warnings: arraySchema(stringSchema())
    },
    additionalProperties: false
  }),
  schemaEntry("profile.merge.patch.v1", "schema.profile.merge.decision.input.v1", "input", "provider-surface.profileMergeDecisionInput", {
    type: "object",
    required: ["profileBuildRunId", "targetRoleId", "currentDocument", "observations", "outputContract"],
    properties: {
      profileBuildRunId: stringSchema(),
      targetRoleId: stringSchema(),
      currentDocument: { type: "object", additionalProperties: true },
      observations: arraySchema({ type: "object", additionalProperties: true }),
      outputContract: stringSchema()
    },
    additionalProperties: false
  }),
  schemaEntry(
    "profile.merge.patch.v1",
    "schema.profile.merge.decision.output.v2",
    "provider_response",
    "@persona-memory/contracts.profileMergeModelOutputSchema",
    profileMergeModelOutputJsonSchema(),
    true
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];

// Builds the model-facing merge decision response schema body.
function profileMergeModelOutputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["decisions"],
    properties: {
      decisions: arraySchema(profileMergeDecisionJsonSchema()),
      sectionSummaries: { type: "array", items: profileMergeSectionSummaryJsonSchema(), maxItems: 20 },
      warnings: { type: "array", items: { type: "string", minLength: 1, maxLength: 240 }, maxItems: 20 }
    },
    additionalProperties: false
  };
}

// Builds one per-observation merge decision schema body.
function profileMergeDecisionJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["observationRecordId", "action", "subsection"],
    properties: {
      observationRecordId: stringSchema(),
      action: enumSchema(profileMergeActionValues),
      subsection: enumSchema(profileMergeSubsectionValues),
      targetItemId: stringSchema(),
      topicKeyHint: { type: "string", minLength: 1, maxLength: 120 },
      revisedSummary: { type: "string", minLength: 1, maxLength: 300 }
    },
    additionalProperties: false
  };
}

// Builds one changed-section summary schema body.
function profileMergeSectionSummaryJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["section", "summary"],
    properties: {
      section: enumSchema(profileSectionValues),
      counterpartRoleId: stringSchema(),
      topicKey: { type: "string", minLength: 1, maxLength: 120 },
      summary: { type: "string", minLength: 1, maxLength: 200 }
    },
    additionalProperties: false
  };
}
