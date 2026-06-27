import {
  personaAnswerProviderOutputSchema,
  type AnswerMode,
  type PersonaAnswerProviderOutput,
  type PersonaDocument
} from "@persona-agent/contracts";
import {
  compileProviderPromptInstructions,
  getPersonaGroundedAnswerSurface,
  providerJsonSchemas,
  providerPromptTemplates
} from "@persona-agent/provider-surface";
import { buildProviderTraceRecord, type ProviderTraceRecord } from "./provider-trace.js";
import type { ResponsesJsonRequest, ResponsesJsonResult, ResponsesProviderClient } from "./provider.js";

export interface BuildPersonaGroundedAnswerRequestInput {
  personaDocument: PersonaDocument;
  question: string;
  mode: AnswerMode;
  retrievedPatternIds: string[];
  retrievedEvidenceRefIds: string[];
  evidenceGapIds: string[];
  boundaryNotes: string[];
  schemaName: string;
}

export interface RunPersonaGroundedAnswerProviderInput {
  client: ResponsesProviderClient;
  request: ResponsesJsonRequest;
}

export interface BuildPersonaAnswerProviderTraceInput {
  workspaceId: string;
  providerTraceId: string;
  response: ResponsesJsonResult;
  createdAt: string;
}

export function buildPersonaGroundedAnswerRequest(input: BuildPersonaGroundedAnswerRequestInput): ResponsesJsonRequest {
  const surface = getPersonaGroundedAnswerSurface();
  const prompt = providerPromptTemplates[surface.promptTemplateId];
  const schema = providerJsonSchemas[surface.jsonSchemaId];
  if (!prompt) {
    throw new Error(`Provider prompt template is not registered: ${surface.promptTemplateId}`);
  }
  if (!schema) {
    throw new Error(`Provider JSON schema is not registered: ${surface.jsonSchemaId}`);
  }
  return {
    schemaName: surface.schemaName,
    jsonSchema: schema.jsonSchema,
    temperature: 0,
    instructions: compileProviderPromptInstructions(prompt),
    inputText: JSON.stringify({
      personaCommitId: input.personaDocument.personaCommitId,
      personId: input.personaDocument.personId,
      question: input.question,
      mode: input.mode,
      retrievedPatternIds: input.retrievedPatternIds,
      retrievedEvidenceRefIds: input.retrievedEvidenceRefIds,
      evidenceGapIds: input.evidenceGapIds,
      boundaryNotes: input.boundaryNotes,
      coreIdentityFacts: input.personaDocument.coreProfile.identityFacts.map((fact) => ({
        id: fact.id,
        statement: fact.statement,
        assertionEvidenceRefIds: fact.assertionEvidenceRefIds,
        confirmationEvidenceRefIds: fact.confirmationEvidenceRefIds ?? []
      })),
      evidenceGaps: input.personaDocument.evidenceGaps.map((gap) => ({
        id: gap.id,
        domain: gap.domain,
        description: gap.description,
        evidenceRefIds: gap.evidenceRefIds
      }))
    })
  };
}

export async function runPersonaGroundedAnswerProvider(
  input: RunPersonaGroundedAnswerProviderInput
): Promise<ResponsesJsonResult> {
  return input.client.createJsonResponse(input.request);
}

export function parsePersonaGroundedAnswerOutput(outputText: string): PersonaAnswerProviderOutput {
  return personaAnswerProviderOutputSchema.parse(JSON.parse(outputText));
}

export function buildPersonaAnswerProviderTrace(input: BuildPersonaAnswerProviderTraceInput): ProviderTraceRecord {
  return buildProviderTraceRecord({
    workspaceId: input.workspaceId,
    providerTraceId: input.providerTraceId,
    provider: "responses_api",
    model: "configured_endpoint",
    requestId: input.response.requestId,
    domain: "answer",
    schemaVersion: "persona_answer_output_v1",
    evidenceWindowId: answerTraceScopeId(input.response.requestBody),
    requestBody: input.response.requestBody,
    rawOutput: input.response.rawResponse,
    validationStatus: "schema_valid",
    ...(typeof input.response.tokenCost === "number" ? { tokenCost: input.response.tokenCost } : {}),
    createdAt: input.createdAt
  });
}

function answerTraceScopeId(requestBody: Record<string, unknown>): string {
  const input = requestBody.input;
  if (!Array.isArray(input)) {
    return "answer_unknown";
  }
  const text = input
    .flatMap((item) =>
      typeof item === "object" && item !== null && "content" in item && Array.isArray(item.content)
        ? item.content
        : []
    )
    .find((content) => typeof content === "object" && content !== null && "text" in content);
  if (typeof text === "object" && text !== null && "text" in text && typeof text.text === "string") {
    try {
      const parsed = JSON.parse(text.text) as { personaCommitId?: string };
      if (parsed.personaCommitId) {
        return `answer_${parsed.personaCommitId}`;
      }
    } catch {
      return "answer_unknown";
    }
  }
  return "answer_unknown";
}
