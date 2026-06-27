import type { ProviderPromptTemplate } from "../types.js";
import { personaGroundedAnswerPromptTemplate } from "./persona-grounded-answer.js";
import { coreWindowExtractionPromptTemplate } from "./window-extraction-core.js";
import { decisionWindowExtractionPromptTemplate } from "./window-extraction-decision.js";
import { dialogueWindowExtractionPromptTemplate } from "./window-extraction-dialogue.js";
import { relationshipWindowExtractionPromptTemplate } from "./window-extraction-relationship.js";
import { topicWindowExtractionPromptTemplate } from "./window-extraction-topic.js";

export { compileProviderPromptInstructions } from "./compiler.js";
export { personaGroundedAnswerPromptTemplate } from "./persona-grounded-answer.js";
export { coreWindowExtractionPromptTemplate } from "./window-extraction-core.js";
export { dialogueWindowExtractionPromptTemplate } from "./window-extraction-dialogue.js";
export { decisionWindowExtractionPromptTemplate } from "./window-extraction-decision.js";
export { relationshipWindowExtractionPromptTemplate } from "./window-extraction-relationship.js";
export { topicWindowExtractionPromptTemplate } from "./window-extraction-topic.js";

export const providerPromptTemplates: Record<string, ProviderPromptTemplate> = {
  window_extraction_core_v1: coreWindowExtractionPromptTemplate,
  window_extraction_dialogue_v1: dialogueWindowExtractionPromptTemplate,
  window_extraction_decision_v1: decisionWindowExtractionPromptTemplate,
  window_extraction_relationship_v1: relationshipWindowExtractionPromptTemplate,
  window_extraction_topic_v1: topicWindowExtractionPromptTemplate,
  persona_grounded_answer_v1: personaGroundedAnswerPromptTemplate
};
