import { describe, expect, it } from "vitest";

import { validateMigrationDecisionRecord } from "@persona-agent/provider-surface";
import { buildMigrationDecisionRecord } from "../helpers/prompt-migration-governance.js";

describe("prompt migration decision validation", () => {
  it("requires reject decisions to include revisit criteria", () => {
    const result = validateMigrationDecisionRecord(
      buildMigrationDecisionRecord("window_extraction.core", {
        decision: "reject",
        revisitCriteria: ""
      })
    );

    expect(result.issues).toContain("window_extraction.core: reject decisions require revisitCriteria");
  });

  it("requires promoted production decisions to preserve replay and local artifacts", () => {
    const result = validateMigrationDecisionRecord(
      buildMigrationDecisionRecord("window_extraction.core", {
        decision: "promote_candidate",
        productionRuntimeAllowed: true,
        localArtifactReference: "",
        requiredGates: ["schema_compliance"]
      })
    );

    expect(result.issues).toContain("window_extraction.core: promote_candidate decisions require replayability gate");
    expect(result.issues).toContain("window_extraction.core: production runtime requires a local artifact reference");
  });

  it("detects drift from current provider-surface registry metadata", () => {
    const result = validateMigrationDecisionRecord(
      buildMigrationDecisionRecord("window_extraction.core", {
        currentJsonSchemaId: "wrong_schema"
      })
    );

    expect(result.issues).toContain("window_extraction.core: currentJsonSchemaId must be core_window_output_v1");
  });
});
