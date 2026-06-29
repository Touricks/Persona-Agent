import { describe, expect, it } from "vitest";

import {
  canUseFixtureInExternalWorkspace,
  validateEvaluationFixtureSet
} from "@persona-agent/provider-surface";
import { buildFixtureSet } from "../helpers/prompt-migration-governance.js";

describe("prompt migration fixture boundary", () => {
  it("allows only synthetic or redacted fixtures in external prompt workspaces", () => {
    expect(canUseFixtureInExternalWorkspace("synthetic")).toBe(true);
    expect(canUseFixtureInExternalWorkspace("redacted")).toBe(true);
    expect(canUseFixtureInExternalWorkspace("local_only")).toBe(false);
    expect(canUseFixtureInExternalWorkspace("prohibited_external")).toBe(false);
  });

  it("rejects local-only and prohibited fixture classes for external use", () => {
    for (const dataClass of ["local_only", "prohibited_external"] as const) {
      const result = validateEvaluationFixtureSet(buildFixtureSet({ dataClass, externalWorkspaceUse: true }));
      expect(result.issues).toContain(
        `fixture_prompt_migration_20260628: ${dataClass} fixtures cannot leave the local project boundary`
      );
    }
  });
});
