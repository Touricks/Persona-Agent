import { describe, expect, test } from "vitest";

import { createRepositoryError, schema, withTransaction } from "@persona-agent/db";

describe("database foundation exports", () => {
  test("repository errors and transaction runner are available through the public package", async () => {
    const error = createRepositoryError("not_found", "Workspace was not found");

    expect(error.code).toBe("not_found");
    expect(error.message).toBe("Workspace was not found");
    expect(Object.keys(schema).sort()).toEqual([
      "attitudeCards",
      "canonicalTimelineMessages",
      "correctionGuidance",
      "evidenceGaps",
      "evidenceSpans",
      "feedbackEvents",
      "memoryDocumentVersions",
      "memoryDocuments",
      "memoryEntries",
      "personaWorkspaces",
      "personalityExtractionRuns",
      "personalitySignals",
      "sourceDocuments",
      "speakerBindings",
      "transferAnswers",
      "transferQuestions"
    ]);

    const result = await withTransaction(
      {
        transaction: async (callback) => callback({ marker: "tx" })
      },
      async (tx) => tx.marker
    );

    expect(result).toBe("tx");
  });
});
