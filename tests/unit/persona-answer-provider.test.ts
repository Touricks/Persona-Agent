import { describe, expect, it } from "vitest";

import {
  buildPersonaAnswerProviderTrace,
  buildPersonaGroundedAnswerRequest,
  parsePersonaGroundedAnswerOutput,
  runPersonaGroundedAnswerProvider
} from "@persona-agent/ai";
import type { PersonaDocument } from "@persona-agent/contracts";
import {
  compileProviderPromptInstructions,
  getPersonaGroundedAnswerSurface,
  providerJsonSchemas,
  providerPromptTemplates
} from "@persona-agent/provider-surface";

const generatedAt = "2026-06-27T07:30:00.000Z";

describe("persona grounded answer provider", () => {
  it("builds commit-pinned request, parses strict output, and redacts provider trace", async () => {
    const surface = getPersonaGroundedAnswerSurface();
    const prompt = providerPromptTemplates[surface.promptTemplateId];
    const schema = providerJsonSchemas[surface.jsonSchemaId];
    const request = buildPersonaGroundedAnswerRequest({
      personaDocument: personaDocument(),
      question: "How should I use this decision preference?",
      mode: "applied",
      retrievedPatternIds: ["identity_decision_style"],
      retrievedEvidenceRefIds: ["evref_answer"],
      evidenceGapIds: [],
      boundaryNotes: ["Use only selected commit evidence."],
      schemaName: "caller_schema_name_should_not_win"
    });

    expect(request.inputText).toContain("commit_answer");
    expect(request.inputText).toContain("evref_answer");
    expect(request.instructions).toBe(compileProviderPromptInstructions(prompt));
    expect(request.instructions).toContain("Dynamic / Retrieved Content");
    expect(request.instructions).toContain("JSON schema");
    expect(request.instructions).not.toContain(prompt.maintainer.purpose);
    expect(request.schemaName).toBe(surface.schemaName);
    expect(request.jsonSchema).toEqual(schema.jsonSchema);

    const result = await runPersonaGroundedAnswerProvider({
      client: {
        createJsonResponse: async (providerRequest) => ({
          responseId: "resp_answer",
          requestId: "req_answer",
          outputText: JSON.stringify({
            answer: "Use the selected commit evidence as a bounded application.",
            boundaryNotes: ["The answer is scoped to the selected commit."]
          }),
          rawResponse: { id: "resp_answer" },
          requestBody: {
            headers: {
              Authorization: "Bearer secret-token"
            },
            input: [{ content: [{ text: providerRequest.inputText }] }]
          }
        })
      },
      request
    });

    expect(parsePersonaGroundedAnswerOutput(result.outputText)).toMatchObject({
      answer: "Use the selected commit evidence as a bounded application."
    });

    const trace = buildPersonaAnswerProviderTrace({
      workspaceId: "ws_test",
      providerTraceId: "trace_answer",
      response: result,
      createdAt: generatedAt
    });

    expect(JSON.stringify(trace.requestBody)).not.toContain("secret-token");
    expect(trace).toMatchObject({
      domain: "answer",
      schemaVersion: "persona_answer_output_v1",
      evidenceWindowId: "answer_commit_answer"
    });
  });
});

function personaDocument(): PersonaDocument {
  return {
    workspaceId: "ws_test",
    personId: "person_test",
    personaCommitId: "commit_answer",
    commitNumber: 1,
    coreProfile: {
      id: "core_answer",
      workspaceId: "ws_test",
      personId: "person_test",
      snapshotId: "snap_answer",
      identityFacts: [
        {
          id: "identity_decision_style",
          statement: "Prefers source-linked decision summaries.",
          assertionEvidenceRefIds: ["evref_answer"]
        }
      ],
      valueSystem: {},
      generatedAt
    },
    dialogueProfile: {
      personId: "person_test",
      snapshotId: "snap_answer",
      patterns: {},
      generatedAt
    },
    decisionProfile: {
      personId: "person_test",
      snapshotId: "snap_answer",
      patterns: {},
      generatedAt
    },
    relationshipMemories: [],
    topicMemories: [],
    evidenceGaps: [],
    dynamicContext: [],
    generatedAt
  };
}
