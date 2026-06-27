import type { ProviderJsonSchemaDefinition } from "../types.js";
import { commonWindowSchema, observationMap, withDomainProperties } from "./common.js";

export const decisionWindowOutputSchemaDefinition: ProviderJsonSchemaDefinition = {
  id: "decision_window_output_v1",
  schemaName: "decision_window_output_v1",
  schemaVersion: "decision_window_output_v1",
  jsonSchema: withDomainProperties(commonWindowSchema, {
    decisionPatterns: observationMap([
      "problem_framing",
      "decision_criteria",
      "evidence_threshold",
      "risk_handling",
      "uncertainty_handling",
      "tradeoff_style",
      "responsibility_boundary",
      "time_horizon",
      "stakeholder_consideration",
      "action_orientation"
    ])
  }),
  runtimeParserRef: "@persona-agent/contracts/decisionWindowOutputSchema"
};
