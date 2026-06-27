import { providerJsonSchemas, providerDefaultPolicyVersion } from "./schemas/index.js";
import type { ProviderCallId, ProviderSurfaceDomain, ProviderSurfaceRegistryEntry } from "./types.js";

const windowConsumer = "packages/ai/src/v8/window-extraction.ts";

const registryEntries = [
  windowEntry("window_extraction.core", "core", "window_extraction_core_v1", "core_window_output_v1"),
  windowEntry("window_extraction.dialogue", "dialogue", "window_extraction_dialogue_v1", "dialogue_window_output_v1"),
  windowEntry("window_extraction.decision", "decision", "window_extraction_decision_v1", "decision_window_output_v1"),
  windowEntry(
    "window_extraction.relationship",
    "relationship",
    "window_extraction_relationship_v1",
    "relationship_window_output_v1"
  ),
  windowEntry("window_extraction.topic", "topic", "window_extraction_topic_v1", "topic_window_output_v1"),
  answerEntry()
] as const satisfies readonly ProviderSurfaceRegistryEntry[];

export const providerSurfaceRegistry: readonly ProviderSurfaceRegistryEntry[] = registryEntries;

export function getProviderSurfaceEntry(id: ProviderCallId): ProviderSurfaceRegistryEntry {
  const entry = providerSurfaceRegistry.find((surface) => surface.id === id);
  if (!entry) {
    throw new Error(`Unknown provider surface: ${id}`);
  }
  return entry;
}

export function getWindowExtractionSurface(
  domain: Exclude<ProviderSurfaceDomain, "answer">
): ProviderSurfaceRegistryEntry {
  return getProviderSurfaceEntry(`window_extraction.${domain}`);
}

export function getPersonaGroundedAnswerSurface(): ProviderSurfaceRegistryEntry {
  return getProviderSurfaceEntry("persona_grounded_answer");
}

function windowEntry(
  id: ProviderCallId,
  domain: Exclude<ProviderSurfaceDomain, "answer">,
  promptTemplateId: string,
  jsonSchemaId: string
): ProviderSurfaceRegistryEntry {
  const schema = providerJsonSchemas[jsonSchemaId];
  if (!schema) {
    throw new Error(`Provider JSON schema is not registered: ${jsonSchemaId}`);
  }
  return {
    id,
    domain,
    promptTemplateId,
    jsonSchemaId: schema.id,
    schemaName: schema.schemaName,
    schemaVersion: schema.schemaVersion,
    policyVersion: providerDefaultPolicyVersion,
    consumer: windowConsumer,
    runtimeParserRef: schema.runtimeParserRef,
    status: "active"
  };
}

function answerEntry(): ProviderSurfaceRegistryEntry {
  const schema = providerJsonSchemas.persona_answer_output_v1;
  if (!schema) {
    throw new Error("Provider JSON schema is not registered: persona_answer_output_v1");
  }
  return {
    id: "persona_grounded_answer",
    domain: "answer",
    promptTemplateId: "persona_grounded_answer_v1",
    jsonSchemaId: schema.id,
    schemaName: schema.schemaName,
    schemaVersion: schema.schemaVersion,
    policyVersion: providerDefaultPolicyVersion,
    consumer: "packages/ai/src/v8/persona-answer.ts",
    runtimeParserRef: schema.runtimeParserRef,
    status: "active"
  };
}
