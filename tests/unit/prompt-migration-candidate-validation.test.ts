import { describe, expect, it } from "vitest";

import {
  validatePromptCandidateRecord,
  validatePromptCandidateTransition
} from "@persona-agent/provider-surface";
import {
  buildFixtureSet,
  buildPromptCandidate
} from "../helpers/prompt-migration-governance.js";

describe("prompt migration candidate validation", () => {
  it("allows only documented candidate status transitions", () => {
    expect(validatePromptCandidateTransition("draft", "under_review")).toEqual({ ok: true, issues: [] });
    expect(validatePromptCandidateTransition("draft", "promoted").issues).toContain(
      "candidate transition draft -> promoted is not allowed"
    );
  });

  it("rejects mutable external references for production-eligible candidates", () => {
    const result = validatePromptCandidateRecord(
      buildPromptCandidate({
        externalReference: "tag:production",
        externalReferenceKind: "mutable_alias_only"
      })
    );

    expect(result.issues).toContain(
      "candidate_window_extraction_core_20260628_001: mutable external aliases are not production eligible"
    );
    expect(result.issues).toContain(
      "candidate_window_extraction_core_20260628_001: externalReference must resolve to an immutable version before promotion"
    );
  });

  it("rejects external candidates that use local-only fixtures", () => {
    const result = validatePromptCandidateRecord(buildPromptCandidate(), buildFixtureSet({ dataClass: "local_only" }));

    expect(result.issues).toContain(
      "candidate_window_extraction_core_20260628_001: fixture set fixture_prompt_migration_20260628 cannot be copied to an external prompt workspace"
    );
  });
});
