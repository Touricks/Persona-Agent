import { describe, expect, it } from "vitest";

import {
  personaDocumentTable,
  personaHeadTable,
  personaRepositoryCommitTable,
  personaSnapshotTable,
  repositoryNames
} from "@persona-agent/db";

describe("persona DB schema", () => {
  it("exposes persona repository tables and repository name", () => {
    expect(personaRepositoryCommitTable[Symbol.for("drizzle:Name")]).toBe("persona_repository_commits");
    expect(personaSnapshotTable[Symbol.for("drizzle:Name")]).toBe("persona_snapshots");
    expect(personaHeadTable[Symbol.for("drizzle:Name")]).toBe("persona_heads");
    expect(personaDocumentTable[Symbol.for("drizzle:Name")]).toBe("persona_documents");
    expect(repositoryNames).toContain("personaRepository");
  });
});
