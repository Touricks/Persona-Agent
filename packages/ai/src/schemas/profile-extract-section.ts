// Registered schemas for the per-section ProfileBuild extraction surfaces: the paginated read escape
// hatch, the in-loop dry-run verifier, and the section-signal emitter. The dry-run input and emit
// input are model-facing (the extraction agent authors them), so every nested object is closed with
// additionalProperties:false; tool outputs are authored by the verifier/backend and are not model-facing.
import type { JsonSchemaObject, ProviderResponseSchemaEntry } from "../types";
import { profileSectionValues } from "../types";
import { profileCandidateRejectionReasons } from "../verification-remediation";
import { arraySchema, booleanSchema, enumSchema, schemaEntry, stringSchema } from "./json-schema-builders";

export const profileExtractSectionSchemas = [
  schemaEntry(
    "profile.extract.messages.read.v1",
    "schema.profile.extract.messages.read.input.v1",
    "input",
    "provider-surface.readSourceMessagesInput",
    messagesReadInputJsonSchema()
  ),
  schemaEntry(
    "profile.extract.messages.read.v1",
    "schema.profile.extract.messages.read.output.v1",
    "output",
    "provider-surface.readSourceMessagesOutput",
    messagesReadOutputJsonSchema()
  ),
  schemaEntry(
    "profile.extract.verify.dryrun.v1",
    "schema.profile.extract.verify.dryrun.input.v1",
    "input",
    "@persona-memory/contracts.profileSectionVerifyDryrunInputSchema",
    verifyDryrunInputJsonSchema(),
    true
  ),
  schemaEntry(
    "profile.extract.verify.dryrun.v1",
    "schema.profile.extract.verify.dryrun.output.v1",
    "output",
    "provider-surface.profileSectionVerifyDryrunOutput",
    verifyDryrunOutputJsonSchema()
  ),
  schemaEntry(
    "profile.extract.section_signals.emit.v1",
    "schema.profile.extract.section_signals.emit.input.v1",
    "input",
    "@persona-memory/contracts.profileSectionExtractionEmitSchema",
    sectionSignalsEmitInputJsonSchema(),
    true
  ),
  schemaEntry(
    "profile.extract.section_signals.emit.v1",
    "schema.profile.extract.section_signals.emit.output.v1",
    "output",
    "provider-surface.profileSectionSignalsEmitAck",
    sectionSignalsEmitOutputJsonSchema()
  )
] as const satisfies readonly ProviderResponseSchemaEntry[];

// Builds the blueprint paginated read input schema (registered but out of the P0 allowlist, ADR-012).
function messagesReadInputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["profileBuildRunId", "limit"],
    properties: {
      profileBuildRunId: stringSchema(),
      afterMessageId: { anyOf: [{ type: "string", minLength: 1 }, { type: "null" }] },
      limit: { type: "integer", minimum: 1, maximum: 200 }
    },
    additionalProperties: false
  };
}

// Builds the blueprint paginated read output schema.
function messagesReadOutputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["messages", "nextCursor"],
    properties: {
      messages: arraySchema({
        type: "object",
        required: ["messageId", "speakerLabel", "text"],
        properties: {
          messageId: stringSchema(),
          speakerLabel: stringSchema(),
          text: stringSchema()
        },
        additionalProperties: false
      }),
      nextCursor: { anyOf: [{ type: "string", minLength: 1 }, { type: "null" }] }
    },
    additionalProperties: false
  };
}

// Builds the model-facing dry-run verify input schema (bounded to 30 draft candidates).
function verifyDryrunInputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["section", "candidates"],
    properties: {
      section: enumSchema(profileSectionValues),
      candidates: { type: "array", maxItems: 30, items: candidateJsonSchema() }
    },
    additionalProperties: false
  };
}

// Builds the dry-run verify output schema: per-candidate accept/reject with remediation guidance,
// never any backend id (ADR-013 §2). Not model-facing; authored by the deterministic verifier.
function verifyDryrunOutputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["results"],
    properties: {
      results: arraySchema({
        type: "object",
        required: ["candidateIndex", "decision"],
        properties: {
          candidateIndex: { type: "integer", minimum: 0 },
          decision: enumSchema(["accept", "reject"]),
          rejectionReason: enumSchema(profileCandidateRejectionReasons),
          remediationHint: stringSchema(),
          modelFixable: booleanSchema(),
          pointerRepaired: booleanSchema()
        },
        additionalProperties: false
      })
    },
    additionalProperties: false
  };
}

// Builds the model-facing section-signal emit input schema. Exactly one of a non-empty signals array
// XOR a noEvidence declaration is valid; the XOR is stated in the tool description and enforced at
// runtime by the contracts zod parser (JSON Schema keeps section required and both branches optional).
function sectionSignalsEmitInputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["section"],
    properties: {
      section: enumSchema(profileSectionValues),
      signals: arraySchema(sectionSignalJsonSchema()),
      noEvidence: booleanSchema(),
      noEvidenceReason: stringSchema(),
      warnings: arraySchema(stringSchema())
    },
    additionalProperties: false
  };
}

// Builds the emit tool acknowledgement schema (backend-authored, not model-facing).
function sectionSignalsEmitOutputJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["accepted", "recordedSignalCount"],
    properties: {
      accepted: booleanSchema(),
      recordedSignalCount: { type: "integer", minimum: 0 }
    },
    additionalProperties: false
  };
}

// Builds one emitted section signal: a target role hint plus its supporting observations.
function sectionSignalJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["targetRoleHint", "observations"],
    properties: {
      targetRoleHint: stringSchema(),
      observations: arraySchema(observationJsonSchema())
    },
    additionalProperties: false
  };
}

// Builds one draft candidate for dry-run verification: a role-hinted claim with evidence pointers.
// perceivedCounterpartView (ADR-019 B1) is an optional counterpart-view statement, only meaningful
// for relationship_memory observations with direct textual evidence; the schema stays shared across
// all five sections (ADR-012 cache-prefix constraint), so the field is optional here and the merge
// applicator ignores it outside the relationship section.
function candidateJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["targetRoleHint", "claim", "evidencePointers"],
    properties: {
      targetRoleHint: stringSchema(),
      claim: stringSchema(),
      evidencePointers: arraySchema(evidencePointerJsonSchema()),
      scopeHint: scopeHintJsonSchema(),
      perceivedCounterpartView: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds one observation: a narrow claim, its evidence pointers, and an optional scope hint.
// perceivedCounterpartView mirrors candidateJsonSchema (emit and dry-run shapes stay in sync).
function observationJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["claim", "evidencePointers"],
    properties: {
      claim: stringSchema(),
      evidencePointers: arraySchema(evidencePointerJsonSchema()),
      scopeHint: scopeHintJsonSchema(),
      perceivedCounterpartView: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds one evidence pointer: an in-scope messageId, a verbatim quote, and an optional support/counter role.
function evidencePointerJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["messageId", "quote"],
    properties: {
      messageId: stringSchema(),
      quote: stringSchema(),
      role: { type: "string", enum: ["support", "counter"] }
    },
    additionalProperties: false
  };
}

// Builds the optional scope-hint object shared by observations and candidates.
function scopeHintJsonSchema(): JsonSchemaObject {
  return {
    type: "object",
    properties: {
      topicLabel: stringSchema(),
      counterpartSpeakerLabel: stringSchema(),
      situationLabel: stringSchema()
    },
    additionalProperties: false
  };
}
