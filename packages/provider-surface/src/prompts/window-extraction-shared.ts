import type { ProviderJsonSchema, ProviderPromptTemplate, ProviderSurfaceDomain } from "../types.js";

interface WindowExtractionPromptInput {
  id: string;
  domain: Exclude<ProviderSurfaceDomain, "answer">;
  domainContainer: string;
  domainFocus: string;
  schema: ProviderJsonSchema;
  example: {
    label: string;
    input: string;
    output: string;
  };
}

const sharedDynamicContent =
  "You will receive a JSON input with domain, targetPersonId, schemaVersion, policyVersion, correlationId, analysisLens, evidenceWindow, and ordered messages. The evidenceWindow defines the only message range you may inspect. The analysisLens explains the purpose and perspective for this extraction. The domain selects the fixed schema path to fill. The schemaVersion and policyVersion identify the provider contract. The correlationId is trace metadata only and must not be copied into the output.";

const sharedDetailedInstructions = [
  "Use only messages inside the provided EvidenceWindow.",
  "Extract local observations supported by direct quotes from the provided messages.",
  "Every observation must include at least one evidence pointer with messageId and quote.",
  "Use counterEvidence only when a message in the same window weakens or contradicts the claim.",
  "Use scopeHints only for local topic, counterpart, or situation context visible in the window.",
  "Return no_signal when the window has no usable signal for the requested domain.",
  "Return insufficient_context when required local context is missing from the window.",
  "Do not turn one window into a long-term personality conclusion."
];

const windowFieldSemantics = [
  "status describes the extraction result for this EvidenceWindow only, not durable lifecycle state.",
  "missingContext lists unavailable local context needed to interpret the window.",
  "claim is a local CandidateObservation supported by messages inside this window.",
  "evidence contains source pointers inside the window; every pointer needs messageId and quote.",
  "messageId must match an input message id from the EvidenceWindow.",
  "quote must be copied from the corresponding input message text.",
  "counterEvidence contains source pointers that weaken or contradict the claim within the same window.",
  "scopeHints may capture visible topic, counterpart, or situation labels from this window."
];

const windowCriticalRules = [
  "Return JSON only.",
  "Do not output confidence, stability, timeScope, free dimension, subjectPersonId, generated ids, or status inside CandidateObservation.",
  "Do not create EvidenceRef, ObservationRecord, PersonaSnapshot, PersonaDocument, or answer text.",
  "Do not copy correlationId into the output.",
  "Do not reference messages outside the EvidenceWindow.",
  "Do not infer long-term personality from one window."
];

export function createWindowExtractionPromptTemplate(input: WindowExtractionPromptInput): ProviderPromptTemplate {
  return {
    id: input.id,
    maintainer: {
      purpose:
        `Support provider-backed extraction of local CandidateObservation values for the ${input.domain} domain from one EvidenceWindow. It does not generate EvidenceRef, ObservationRecord, PersonaDocument, lifecycle state, or long-term personality conclusions.`,
      driftRisks: [
        "Stay aligned with docs/prd/PRD_v8.md provider output boundaries.",
        "Stay aligned with the provider JSON schema and contracts parser for this domain.",
        "Do not request confidence, stability, timeScope, free dimension, subjectPersonId, provider-generated id, or provider-owned status inside CandidateObservation.",
        "Do not ask the model to create EvidenceRef, ObservationRecord, PersonaSnapshot, PersonaDocument, or answer text.",
        "Do not convert a local window observation into a global persona claim."
      ]
    },
    modelFacingPrompt: {
      roleAndHighLevelTask:
        `You extract local, quote-backed CandidateObservation values for the ${input.domain} Persona Agent domain. Return only JSON that matches the requested schema.`,
      dynamicOrRetrievedContent: sharedDynamicContent,
      detailedTaskInstructions: [
        ...sharedDetailedInstructions,
        `Place observations only under ${input.domainContainer}.`,
        input.domainFocus
      ],
      examples: [input.example],
      repeatCriticalInstructions: {
        jsonSchema: input.schema,
        fieldSemantics: [
          ...windowFieldSemantics,
          `${input.domainContainer} is the domain-specific container selected by the request.`,
          "Use only fixed schema paths inside the selected domain container."
        ],
        criticalRules: windowCriticalRules
      }
    }
  };
}
