import { relationshipWindowOutputSchemaDefinition } from "../schemas/index.js";
import { createWindowExtractionPromptTemplate } from "./window-extraction-shared.js";

export const relationshipWindowExtractionPromptTemplate = createWindowExtractionPromptTemplate({
  id: "window_extraction_relationship_v1",
  domain: "relationship",
  domainContainer: "relationshipPatterns",
  domainFocus:
    "Use the relationship domain for local directed interaction signals between participants, not for global personality or generic communication style.",
  schema: relationshipWindowOutputSchemaDefinition.jsonSchema,
  example: {
    label: "Synthetic relationship-domain window with one quote-backed observation",
    input:
      "domain: relationship\nanalysisLens: infer local relationship interaction\nmessages:\n- messageId: msg_031, speaker: target, text: I pushed back too sharply yesterday; I should have asked what you needed first.\n- messageId: msg_032, speaker: counterpart, text: Thanks for saying that.\n- messageId: msg_033, speaker: target, text: Let us reset and agree on the next step together.",
    output:
      "{\"status\":\"ok\",\"relationshipPatterns\":{\"conflict_repair\":[{\"claim\":\"The target attempts repair after a prior sharp exchange with the counterpart.\",\"evidence\":[{\"messageId\":\"msg_031\",\"quote\":\"I pushed back too sharply yesterday\"},{\"messageId\":\"msg_033\",\"quote\":\"Let us reset and agree on the next step together\"}],\"scopeHints\":{\"counterpartSpeakerLabels\":[\"counterpart\"],\"situationLabel\":\"repair after disagreement\"}}]}}"
  }
});
