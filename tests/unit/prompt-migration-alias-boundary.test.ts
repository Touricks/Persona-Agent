import { describe, expect, it } from "vitest";

import {
  isMutableExternalReference,
  validateMigrationDecisionRecord
} from "@persona-agent/provider-surface";
import { buildMigrationDecisionRecord } from "../helpers/prompt-migration-governance.js";

describe("prompt migration alias boundary", () => {
  it("classifies mutable external aliases as unsafe for production", () => {
    for (const reference of ["latest", "tag:release", "env:production", "langsmith://prompts/core/tags/latest"]) {
      expect(isMutableExternalReference(reference)).toBe(true);
    }

    expect(isMutableExternalReference("langsmith://prompts/core/commits/20260628abcdef")).toBe(false);
  });

  it("rejects production decisions backed only by mutable external aliases", () => {
    const result = validateMigrationDecisionRecord(
      buildMigrationDecisionRecord("window_extraction.core", {
        decision: "promote_candidate",
        productionRuntimeAllowed: true,
        externalReferenceKind: "mutable_alias_only",
        localArtifactReference: "packages/provider-surface/src/prompts/window-extraction-core.ts"
      })
    );

    expect(result.ok).toBe(false);
    expect(result.issues).toContain("window_extraction.core: production runtime cannot depend on a mutable external alias");
  });
});
