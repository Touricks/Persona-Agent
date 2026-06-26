export * from "./workspaces.js";
export * from "./attitude-cards.js";
export * from "./corrections.js";
export * from "./evidence-gaps.js";
export * from "./memory.js";
export * from "./transfer-answers.js";

import { attitudeCards, evidenceSpans } from "./attitude-cards.js";
import { correctionGuidance, feedbackEvents } from "./corrections.js";
import { evidenceGaps } from "./evidence-gaps.js";
import {
  memoryDocumentVersions,
  memoryDocuments,
  memoryEntries,
  personalityExtractionRuns,
  personalitySignals
} from "./memory.js";
import { transferAnswers, transferQuestions } from "./transfer-answers.js";
import {
  canonicalTimelineMessages,
  personaWorkspaces,
  sourceDocuments,
  speakerBindings
} from "./workspaces.js";

export const schema = {
  attitudeCards,
  canonicalTimelineMessages,
  correctionGuidance,
  evidenceGaps,
  evidenceSpans,
  feedbackEvents,
  memoryDocumentVersions,
  memoryDocuments,
  memoryEntries,
  personaWorkspaces,
  personalityExtractionRuns,
  personalitySignals,
  sourceDocuments,
  speakerBindings,
  transferAnswers,
  transferQuestions
};

export type PersonaAgentSchema = typeof schema;
