import { decisionWindowOutputSchemaDefinition } from "../schemas/index.js";
import { createWindowExtractionPromptTemplate } from "./window-extraction-shared.js";

export const decisionWindowExtractionPromptTemplate = createWindowExtractionPromptTemplate({
  id: "window_extraction_decision_v1",
  domain: "decision",
  domainContainer: "decisionPatterns",
  domainFocus:
    "Use the decision domain for local decision criteria, uncertainty handling, tradeoff, time horizon, or stakeholder signals visible in the window.",
  schema: decisionWindowOutputSchemaDefinition.jsonSchema,
  example: {
    label: "Synthetic decision-domain window with one quote-backed observation",
    input:
      "domain: decision\nanalysisLens: infer local decision behavior\nmessages:\n- messageId: msg_021, speaker: target, text: If the risk is unclear, I want a smaller rollout first.\n- messageId: msg_022, speaker: peer, text: That delays the release.\n- messageId: msg_023, speaker: target, text: A staged release still gives us signal without committing everyone.",
    output:
      "{\"status\":\"ok\",\"decisionPatterns\":{\"risk_handling\":[{\"claim\":\"The target prefers reducing unclear risk through a staged rollout in this decision window.\",\"evidence\":[{\"messageId\":\"msg_021\",\"quote\":\"I want a smaller rollout first\"},{\"messageId\":\"msg_023\",\"quote\":\"A staged release still gives us signal without committing everyone\"}],\"scopeHints\":{\"situationLabel\":\"release risk decision\"}}]}}"
  }
});
