import type { ProviderJsonSchemaDefinition } from "../types.js";
import { commonWindowSchema, observationMap, withDomainProperties } from "./common.js";

export const coreWindowOutputSchemaDefinition: ProviderJsonSchemaDefinition = {
  id: "core_window_output_v1",
  schemaName: "core_window_output_v1",
  schemaVersion: "core_window_output_v1",
  jsonSchema: withDomainProperties(commonWindowSchema, {
    identityFactCandidates: observationMap(["display_name", "alias", "role", "organization", "known_context"]),
    valueObservations: observationMap([
      "core_motivation",
      "value_priority",
      "tradeoff_preference",
      "responsibility_boundary",
      "truth_integrity_norm",
      "relationship_norm",
      "growth_learning_norm",
      "risk_safety_norm",
      "resource_time_norm"
    ])
  }),
  runtimeParserRef: "@persona-agent/contracts/coreWindowOutputSchema"
};
