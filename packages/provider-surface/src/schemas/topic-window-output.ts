import type { ProviderJsonSchemaDefinition } from "../types.js";
import { commonWindowSchema, observationMap, withDomainProperties } from "./common.js";

export const topicWindowOutputSchemaDefinition: ProviderJsonSchemaDefinition = {
  id: "topic_window_output_v1",
  schemaName: "topic_window_output_v1",
  schemaVersion: "topic_window_output_v1",
  jsonSchema: withDomainProperties(commonWindowSchema, {
    topicPatterns: observationMap(["stance", "preference", "recurring_concern", "risk_boundary", "relevant_experience"]),
    originalTopicLabels: {
      type: "array",
      items: { type: "string" }
    }
  }),
  runtimeParserRef: "@persona-agent/contracts/topicWindowOutputSchema"
};
