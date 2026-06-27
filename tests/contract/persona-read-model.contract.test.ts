import { describe, expect, it } from "vitest";

import { personaDocumentBuildRequestSchema, personaRestoreRequestSchema } from "@persona-agent/contracts";

describe("persona read-model contracts", () => {
  it("accepts commit-pinned document selectors and restore selectors", () => {
    expect(
      personaDocumentBuildRequestSchema.parse({
        personId: "person_read-model",
        personaCommitId: "commit_read-model",
        generatedAt: "2026-06-27T08:00:00.000Z"
      })
    ).toMatchObject({
      personId: "person_read-model",
      personaCommitId: "commit_read-model"
    });

    expect(
      personaRestoreRequestSchema.parse({
        targetCommitId: "commit_read-model",
        restoreReason: "operator selected previous version",
        restoredAt: "2026-06-27T08:10:00.000Z"
      })
    ).toMatchObject({
      targetCommitId: "commit_read-model"
    });
  });
});
