import type { ProviderJsonSchemaDefinition } from "../types.js";
import { coreWindowOutputSchemaDefinition } from "./core-window-output.js";
import { decisionWindowOutputSchemaDefinition } from "./decision-window-output.js";
import { dialogueWindowOutputSchemaDefinition } from "./dialogue-window-output.js";
import { personaAnswerOutputSchemaDefinition } from "./persona-answer-output.js";
import { relationshipWindowOutputSchemaDefinition } from "./relationship-window-output.js";
import { topicWindowOutputSchemaDefinition } from "./topic-window-output.js";

export { providerDefaultPolicyVersion } from "./common.js";
export { coreWindowOutputSchemaDefinition } from "./core-window-output.js";
export { dialogueWindowOutputSchemaDefinition } from "./dialogue-window-output.js";
export { decisionWindowOutputSchemaDefinition } from "./decision-window-output.js";
export { relationshipWindowOutputSchemaDefinition } from "./relationship-window-output.js";
export { topicWindowOutputSchemaDefinition } from "./topic-window-output.js";
export { personaAnswerOutputSchemaDefinition } from "./persona-answer-output.js";

export const providerJsonSchemas: Record<string, ProviderJsonSchemaDefinition> = {
  core_window_output_v1: coreWindowOutputSchemaDefinition,
  dialogue_window_output_v1: dialogueWindowOutputSchemaDefinition,
  decision_window_output_v1: decisionWindowOutputSchemaDefinition,
  relationship_window_output_v1: relationshipWindowOutputSchemaDefinition,
  topic_window_output_v1: topicWindowOutputSchemaDefinition,
  persona_answer_output_v1: personaAnswerOutputSchemaDefinition
};
