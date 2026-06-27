import { coreWindowOutputSchemaDefinition } from "../schemas/index.js";
import { createWindowExtractionPromptTemplate } from "./window-extraction-shared.js";

export const coreWindowExtractionPromptTemplate = createWindowExtractionPromptTemplate({
  id: "window_extraction_core_v1",
  domain: "core",
  domainContainer: "identityFactCandidates or valueObservations",
  domainFocus:
    "Use the core domain for local identity candidates and local value observations only when the quote directly supports them.",
  schema: coreWindowOutputSchemaDefinition.jsonSchema,
  example: {
    label: "Synthetic core-domain window with one quote-backed observation",
    input:
      "domain: core\nanalysisLens: infer local value or motivation signals\nmessages:\n- messageId: msg_001, speaker: target, text: I would rather delay the launch than publish numbers we cannot defend.\n- messageId: msg_002, speaker: peer, text: That may slow the team down.\n- messageId: msg_003, speaker: target, text: Slower is acceptable if the evidence is clean.",
    output:
      "{\"status\":\"ok\",\"valueObservations\":{\"truth_integrity_norm\":[{\"claim\":\"The target prioritizes defensible evidence over speed in this launch discussion.\",\"evidence\":[{\"messageId\":\"msg_001\",\"quote\":\"I would rather delay the launch than publish numbers we cannot defend.\"},{\"messageId\":\"msg_003\",\"quote\":\"Slower is acceptable if the evidence is clean.\"}],\"scopeHints\":{\"situationLabel\":\"launch quality tradeoff\"}}]}}"
  }
});
