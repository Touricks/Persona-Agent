import { topicWindowOutputSchemaDefinition } from "../schemas/index.js";
import { createWindowExtractionPromptTemplate } from "./window-extraction-shared.js";

export const topicWindowExtractionPromptTemplate = createWindowExtractionPromptTemplate({
  id: "window_extraction_topic_v1",
  domain: "topic",
  domainContainer: "topicPatterns",
  domainFocus:
    "Use the topic domain for local stances, preferences, recurring concerns, risk boundaries, or relevant experiences tied to a visible topic.",
  schema: topicWindowOutputSchemaDefinition.jsonSchema,
  example: {
    label: "Synthetic topic-domain window with one quote-backed observation",
    input:
      "domain: topic\nanalysisLens: infer local topic memory\nmessages:\n- messageId: msg_041, speaker: target, text: For vendor contracts, I care most about exit terms because switching costs become painful later.\n- messageId: msg_042, speaker: peer, text: Price is still important.\n- messageId: msg_043, speaker: target, text: Price matters, but lock-in risk is the part I want visible.",
    output:
      "{\"status\":\"ok\",\"topicPatterns\":{\"risk_boundary\":[{\"claim\":\"For vendor contracts, the target wants lock-in and exit-term risk to stay visible.\",\"evidence\":[{\"messageId\":\"msg_041\",\"quote\":\"I care most about exit terms because switching costs become painful later\"},{\"messageId\":\"msg_043\",\"quote\":\"lock-in risk is the part I want visible\"}],\"scopeHints\":{\"topicLabel\":\"vendor contracts\"}}]},\"originalTopicLabels\":[\"vendor contracts\"]}"
  }
});
