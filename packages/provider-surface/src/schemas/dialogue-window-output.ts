import type { ProviderJsonSchemaDefinition } from "../types.js";
import { commonWindowSchema, observationMap, withDomainProperties } from "./common.js";

export const dialogueWindowOutputSchemaDefinition: ProviderJsonSchemaDefinition = {
  id: "dialogue_window_output_v1",
  schemaName: "dialogue_window_output_v1",
  schemaVersion: "dialogue_window_output_v1",
  jsonSchema: withDomainProperties(commonWindowSchema, {
    dialoguePatterns: observationMap([
      "directness",
      "hedging",
      "warmth",
      "supportiveness",
      "boundary",
      "initiative",
      "conflict_style",
      "repair_style",
      "evidence_orientation",
      "emotional_disclosure",
      "memory_usage"
    ])
  }),
  runtimeParserRef: "@persona-agent/contracts/dialogueWindowOutputSchema"
};
