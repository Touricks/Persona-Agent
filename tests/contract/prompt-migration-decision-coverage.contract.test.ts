import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  getActivePromptSurfaces,
  validateMigrationDecisionCoverage,
  type PromptMigrationDecisionRecord
} from "@persona-agent/provider-surface";

const decisionRecords = JSON.parse(
  readFileSync("specs/007-prompt-surface-migration/governance/migration-decisions/current-surfaces.json", "utf8")
) as PromptMigrationDecisionRecord[];

describe("prompt migration decision coverage", () => {
  it("has one migration decision for every active provider surface", () => {
    const activeSurfaceIds = getActivePromptSurfaces().map((surface) => surface.id);

    expect(decisionRecords.map((record) => record.promptSurfaceId)).toEqual(activeSurfaceIds);
    expect(validateMigrationDecisionCoverage(decisionRecords)).toEqual({ ok: true, issues: [] });
  });
});
