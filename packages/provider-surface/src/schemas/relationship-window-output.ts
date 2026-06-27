import type { ProviderJsonSchemaDefinition } from "../types.js";
import { commonWindowSchema, observationMap, withDomainProperties } from "./common.js";

export const relationshipWindowOutputSchemaDefinition: ProviderJsonSchemaDefinition = {
  id: "relationship_window_output_v1",
  schemaName: "relationship_window_output_v1",
  schemaVersion: "relationship_window_output_v1",
  jsonSchema: withDomainProperties(commonWindowSchema, {
    relationshipPatterns: observationMap([
      "attitude",
      "trust",
      "closeness",
      "role_expectation",
      "interaction_pattern",
      "conflict_repair",
      "stage_change"
    ])
  }),
  runtimeParserRef: "@persona-agent/contracts/relationshipWindowOutputSchema"
};
