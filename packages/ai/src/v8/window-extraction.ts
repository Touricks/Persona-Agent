import {
  coreWindowOutputSchema,
  decisionWindowOutputSchema,
  dialogueWindowOutputSchema,
  relationshipWindowOutputSchema,
  topicWindowOutputSchema,
	  type CanonicalTimelineMessage,
	  type EvidenceWindow,
	  type AnalysisLens,
	  type PersonaDomain
	} from "@persona-agent/contracts";
import type { ResponsesJsonRequest } from "./provider.js";

export interface BuildWindowExtractionRequestInput {
  domain: PersonaDomain;
  schemaName: string;
  evidenceWindow: EvidenceWindow;
  timelineMessages: CanonicalTimelineMessage[];
  analysisLens: AnalysisLens;
  targetPersonId: string;
  schemaVersion: string;
  policyVersion: string;
  correlationId: string;
}

export interface ParseWindowExtractionOutputInput {
  domain: PersonaDomain;
  outputText: string;
  allowedMessageIds?: string[];
}

export type WindowExtractionParseResult =
  | {
      ok: true;
      parseStatus: "schema_valid";
      parsedOutput: unknown;
    }
  | {
      ok: false;
      parseStatus: "parse_rejected";
      rejectionReason: "malformed_json" | "schema_rejected" | "message_outside_window";
      errorMessage: string;
    };

export function buildWindowExtractionRequest(input: BuildWindowExtractionRequestInput): ResponsesJsonRequest {
  const messages = input.timelineMessages
    .filter((message) => input.evidenceWindow.messageIds.includes(message.id))
    .sort((left, right) => left.orderIndex - right.orderIndex)
    .map((message) => ({
      id: message.id,
      speaker: message.sourceSpeakerLabel,
      timestamp: message.timestamp,
      text: message.text
    }));

  return {
    schemaName: input.schemaName,
    jsonSchema: jsonSchemaForDomain(input.domain),
    temperature: 0,
    instructions:
	      "Extract only local, quote-backed CandidateObservations for the requested fixed schema path. Return JSON only.",
	    inputText: JSON.stringify({
	      domain: input.domain,
	      targetPersonId: input.targetPersonId,
	      schemaVersion: input.schemaVersion,
	      policyVersion: input.policyVersion,
	      correlationId: input.correlationId,
	      analysisLens: {
	        id: input.analysisLens.id,
	        name: input.analysisLens.name,
	        purpose: input.analysisLens.purpose,
	        perspectivePersonId: input.analysisLens.perspectivePersonId,
	        targetPersonIds: input.analysisLens.targetPersonIds,
	        contextPersonIds: input.analysisLens.contextPersonIds,
	        excludedPersonIds: input.analysisLens.excludedPersonIds
	      },
	      evidenceWindow: {
	        id: input.evidenceWindow.id,
	        messageIds: input.evidenceWindow.messageIds,
        policyVersion: input.evidenceWindow.policyVersion
      },
      messages
    })
  };
}

export function parseWindowExtractionOutput(input: ParseWindowExtractionOutputInput) {
  const parsed = JSON.parse(input.outputText) as unknown;
  switch (input.domain) {
    case "core":
      return coreWindowOutputSchema.parse(parsed);
    case "dialogue":
      return dialogueWindowOutputSchema.parse(parsed);
    case "decision":
      return decisionWindowOutputSchema.parse(parsed);
    case "relationship":
      return relationshipWindowOutputSchema.parse(parsed);
    case "topic":
      return topicWindowOutputSchema.parse(parsed);
  }
}

export function safeParseWindowExtractionOutput(input: ParseWindowExtractionOutputInput): WindowExtractionParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.outputText) as unknown;
  } catch (error) {
    return {
      ok: false,
      parseStatus: "parse_rejected",
      rejectionReason: "malformed_json",
      errorMessage: error instanceof Error ? error.message : String(error)
    };
  }

  const schema = schemaForDomain(input.domain);
  const result = schema.safeParse(parsed);
  if (!result.success) {
    return {
      ok: false,
      parseStatus: "parse_rejected",
      rejectionReason: "schema_rejected",
      errorMessage: result.error.message
    };
  }
  if (input.allowedMessageIds) {
    const allowed = new Set(input.allowedMessageIds);
    for (const messageId of collectEvidenceMessageIds(result.data)) {
      if (!allowed.has(messageId)) {
        return {
          ok: false,
          parseStatus: "parse_rejected",
          rejectionReason: "message_outside_window",
          errorMessage: `Provider output referenced message ${messageId} outside the evidence window.`
        };
      }
    }
  }
  return { ok: true, parseStatus: "schema_valid", parsedOutput: result.data };
}

function schemaForDomain(domain: PersonaDomain) {
  switch (domain) {
    case "core":
      return coreWindowOutputSchema;
    case "dialogue":
      return dialogueWindowOutputSchema;
    case "decision":
      return decisionWindowOutputSchema;
    case "relationship":
      return relationshipWindowOutputSchema;
    case "topic":
      return topicWindowOutputSchema;
  }
}

function collectEvidenceMessageIds(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectEvidenceMessageIds(item));
  }
  if (!value || typeof value !== "object") {
    return [];
  }
  const objectValue = value as Record<string, unknown>;
  const directEvidence = Array.isArray(objectValue.evidence)
    ? objectValue.evidence.flatMap((item) =>
        item && typeof item === "object" && typeof (item as Record<string, unknown>).messageId === "string"
          ? [String((item as Record<string, unknown>).messageId)]
          : []
      )
    : [];
  const nestedEvidence = Object.entries(objectValue)
    .filter(([key]) => key !== "evidence")
    .flatMap(([, nested]) => collectEvidenceMessageIds(nested));
  return [...directEvidence, ...nestedEvidence];
}

function jsonSchemaForDomain(domain: PersonaDomain): Record<string, unknown> {
  const status = {
    type: "string",
    enum: ["ok", "no_signal", "not_applicable", "needs_cross_window_support", "insufficient_context"]
  };
  const common = {
    type: "object",
    properties: {
      status,
      missingContext: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: ["status"],
    additionalProperties: false
  };

  if (domain === "core") {
    return withDomainProperties(common, {
      identityFactCandidates: observationMap(["display_name", "alias", "role", "organization", "known_context"]),
      valueObservations: observationMap([
        "core_motivation",
        "value_priority",
        "tradeoff_preference",
        "responsibility_boundary",
        "truth_integrity_norm",
        "relationship_norm",
        "growth_learning_norm",
        "risk_safety_norm",
        "resource_time_norm"
      ])
    });
  }
  if (domain === "dialogue") {
    return withDomainProperties(common, {
      dialoguePatterns: observationMap([
        "directness",
        "hedging",
        "warmth",
        "supportiveness",
        "boundary",
        "initiative",
        "conflict_style",
        "repair_style",
        "evidence_orientation",
        "emotional_disclosure",
        "memory_usage"
      ])
    });
  }
  if (domain === "decision") {
    return withDomainProperties(common, {
      decisionPatterns: observationMap([
        "problem_framing",
        "decision_criteria",
        "evidence_threshold",
        "risk_handling",
        "uncertainty_handling",
        "tradeoff_style",
        "responsibility_boundary",
        "time_horizon",
        "stakeholder_consideration",
        "action_orientation"
      ])
    });
  }
  if (domain === "relationship") {
    return withDomainProperties(common, {
      relationshipPatterns: observationMap([
        "attitude",
        "trust",
        "closeness",
        "role_expectation",
        "interaction_pattern",
        "conflict_repair",
        "stage_change"
      ])
    });
  }
  return withDomainProperties(common, {
    topicPatterns: observationMap(["stance", "preference", "recurring_concern", "risk_boundary", "relevant_experience"]),
    originalTopicLabels: {
      type: "array",
      items: { type: "string" }
    }
  });
}

function withDomainProperties(
  base: Record<string, unknown> & { properties: Record<string, unknown> },
  properties: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...base,
    properties: {
      ...base.properties,
      ...properties
    }
  };
}

function observationMap(keys: string[]): Record<string, unknown> {
  return {
    type: "object",
    properties: Object.fromEntries(keys.map((key) => [key, { type: "array", items: candidateObservationSchema() }])),
    additionalProperties: false
  };
}

function candidateObservationSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      claim: { type: "string" },
      evidence: {
        type: "array",
        items: evidencePointerSchema(),
        minItems: 1
      },
      counterEvidence: {
        type: "array",
        items: evidencePointerSchema()
      },
      scopeHints: {
        type: "object",
        properties: {
          topicLabel: { type: "string" },
          counterpartSpeakerLabels: {
            type: "array",
            items: { type: "string" }
          },
          situationLabel: { type: "string" }
        },
        additionalProperties: false
      }
    },
    required: ["claim", "evidence"],
    additionalProperties: false
  };
}

function evidencePointerSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      messageId: { type: "string" },
      quote: { type: "string" }
    },
    required: ["messageId", "quote"],
    additionalProperties: false
  };
}
