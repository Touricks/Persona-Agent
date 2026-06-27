export function createV8TestWorkspace() {
  return {
    workspaceId: "ws_test",
    sourceDocumentId: "src_test",
    personId: "person_test",
    analysisLensId: "lens_test"
  };
}

export const v8FixturePaths = {
  feishuReference: "tests/fixtures/v8/import/feishu-reference.txt",
  acceptedJsonl: "tests/fixtures/v8/import/canonical-input.accepted.jsonl",
  rejectedJsonl: "tests/fixtures/v8/import/canonical-input.rejected.jsonl",
  providerForbiddenFields: "tests/fixtures/v8/provider/forbidden-fields.json",
  evidenceQuoteValidation: "tests/fixtures/v8/evidence/quote-validation.json",
  commitAnswerSeed: "tests/fixtures/v8/persona/commit-answer-seed.json"
} as const;
