const providerPolicyVersion = "provider_policy_v1";

export const providerDefaultPolicyVersion = providerPolicyVersion;

export const statusSchema = {
  type: "string",
  enum: ["ok", "no_signal", "not_applicable", "needs_cross_window_support", "insufficient_context"]
} as const;

export const commonWindowSchema = {
  type: "object",
  properties: {
    status: statusSchema,
    missingContext: {
      type: "array",
      items: { type: "string" }
    }
  },
  required: ["status"],
  additionalProperties: false
} as const;

export function withDomainProperties(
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

export function observationMap(keys: string[]): Record<string, unknown> {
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
