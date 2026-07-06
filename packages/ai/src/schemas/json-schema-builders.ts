// Shared JSON schema node builders and the schema-entry factory for the AI registry.
import { SURFACE_VERSION, type JsonSchemaObject, type ProviderResponseSchemaEntry, type SurfaceId, type SurfaceSchemaKind } from "../types";

// Creates one registered response schema entry with the shared surface version.
export function schemaEntry(
  surfaceId: SurfaceId,
  schemaId: string,
  schemaKind: SurfaceSchemaKind,
  runtimeParserRef: string,
  jsonSchema: JsonSchemaObject,
  modelFacing = false
): ProviderResponseSchemaEntry {
  return {
    schemaId,
    surfaceId,
    schemaVersion: SURFACE_VERSION,
    schemaKind,
    runtimeParserRef,
    modelFacing,
    jsonSchema
  };
}

// Builds a string JSON schema node.
export function stringSchema(): JsonSchemaObject {
  return { type: "string", minLength: 1 };
}

// Builds a boolean JSON schema node.
export function booleanSchema(): JsonSchemaObject {
  return { type: "boolean" };
}

// Builds an enum JSON schema node from a readonly string list.
export function enumSchema(values: readonly string[]): JsonSchemaObject {
  return { type: "string", enum: values };
}

// Builds an array JSON schema node.
export function arraySchema(items: JsonSchemaObject): JsonSchemaObject {
  return { type: "array", items };
}

// Builds the string ProfileBlock tool output wrapper.
export function profileBlockOutputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["profileBlock"],
    properties: {
      profileBlock: stringSchema(),
      // ADR-018/E4 backend-owned retrieval telemetry; optional, absent when PERSONA_CHAT_RAG=off,
      // never forwarded to the model (runtimes copy it into trace rows only).
      retrievalMeta: {
        type: "object",
        required: ["strategy", "query", "hits"],
        properties: {
          strategy: { type: "string", enum: ["rag", "degraded"] },
          query: stringSchema(),
          hits: {
            type: "array",
            items: {
              type: "object",
              required: ["refId", "score"],
              properties: { refId: stringSchema(), score: { type: "number" } },
              additionalProperties: false
            }
          },
          embeddingEndpointId: stringSchema(),
          fallbackReason: stringSchema()
        },
        additionalProperties: false
      }
    },
    additionalProperties: false
  };
}

// Builds source-document-only workflow input schema bodies.
export function sourceDocumentOnlyInputSchema(): JsonSchemaObject {
  return {
    type: "object",
    required: ["sourceDocumentId"],
    properties: {
      sourceDocumentId: stringSchema()
    },
    additionalProperties: false
  };
}

// Builds a small readiness output schema for workflow-control tools.
export function readinessOutputSchema(flagName: string): JsonSchemaObject {
  return {
    type: "object",
    required: [flagName],
    properties: {
      [flagName]: booleanSchema(),
      warningCount: { type: "integer", minimum: 0 }
    },
    additionalProperties: false
  };
}
