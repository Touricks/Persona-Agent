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
import {
  compileProviderPromptInstructions,
  getWindowExtractionSurface,
  providerJsonSchemas,
  providerPromptTemplates
} from "@persona-agent/provider-surface";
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
  const surface = getWindowExtractionSurface(input.domain);
  const prompt = providerPromptTemplates[surface.promptTemplateId];
  const schema = providerJsonSchemas[surface.jsonSchemaId];
  if (!prompt) {
    throw new Error(`Provider prompt template is not registered: ${surface.promptTemplateId}`);
  }
  if (!schema) {
    throw new Error(`Provider JSON schema is not registered: ${surface.jsonSchemaId}`);
  }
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
    schemaName: surface.schemaName,
    jsonSchema: schema.jsonSchema,
    temperature: 0,
    instructions: compileProviderPromptInstructions(prompt),
    inputText: JSON.stringify({
      domain: input.domain,
      targetPersonId: input.targetPersonId,
      schemaVersion: surface.schemaVersion,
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
