import { dialogueWindowOutputSchemaDefinition } from "../schemas/index.js";
import { createWindowExtractionPromptTemplate } from "./window-extraction-shared.js";

export const dialogueWindowExtractionPromptTemplate = createWindowExtractionPromptTemplate({
  id: "window_extraction_dialogue_v1",
  domain: "dialogue",
  domainContainer: "dialoguePatterns",
  domainFocus:
    "Use the dialogue domain for local communication behavior, wording, repair, boundary, or evidence-orientation signals visible in the window.",
  schema: dialogueWindowOutputSchemaDefinition.jsonSchema,
  example: {
    label: "Synthetic dialogue-domain window with one quote-backed observation",
    input:
      "domain: dialogue\nanalysisLens: infer local communication signals\nmessages:\n- messageId: msg_011, speaker: target, text: I may be missing context, so can you share the source before we decide?\n- messageId: msg_012, speaker: peer, text: I can send the doc later.\n- messageId: msg_013, speaker: target, text: Then let us hold the decision until the doc is visible.",
    output:
      "{\"status\":\"ok\",\"dialoguePatterns\":{\"evidence_orientation\":[{\"claim\":\"The target asks for source material before moving a decision forward in this exchange.\",\"evidence\":[{\"messageId\":\"msg_011\",\"quote\":\"can you share the source before we decide?\"},{\"messageId\":\"msg_013\",\"quote\":\"hold the decision until the doc is visible\"}],\"scopeHints\":{\"situationLabel\":\"decision discussion\"}}]}}"
  }
});
