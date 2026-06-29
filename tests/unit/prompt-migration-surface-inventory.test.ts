import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  getActivePromptSurfaces,
  providerSurfaceRegistry,
  validateMigrationDecisionCoverage,
  type PromptMigrationDecisionRecord
} from "@persona-agent/provider-surface";

const decisionRecords = JSON.parse(
  readFileSync("specs/007-prompt-surface-migration/governance/migration-decisions/current-surfaces.json", "utf8")
) as PromptMigrationDecisionRecord[];

describe("prompt migration surface inventory", () => {
  it("enumerates active provider surfaces from the runtime registry", () => {
    expect(getActivePromptSurfaces()).toEqual(providerSurfaceRegistry.filter((surface) => surface.status === "active"));
    expect(getActivePromptSurfaces()).toHaveLength(6);
  });

  it("validates one decision record per active provider surface", () => {
    expect(validateMigrationDecisionCoverage(decisionRecords)).toEqual({ ok: true, issues: [] });

    const missingOne = decisionRecords.filter((record) => record.promptSurfaceId !== "persona_grounded_answer");
    expect(validateMigrationDecisionCoverage(missingOne).issues).toContain(
      "persona_grounded_answer: missing migration decision record"
    );
  });
});
