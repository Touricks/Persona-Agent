import { describe, expect, it } from "vitest";

import { validatePromptPromotionRecord } from "@persona-agent/provider-surface";
import {
  buildMigrationDecisionRecord,
  buildPromptPromotionRecord
} from "../helpers/prompt-migration-governance.js";

describe("prompt promotion record contract", () => {
  it("requires complete promotion evidence and rollback metadata", () => {
    const decision = buildMigrationDecisionRecord();
    const promotion = buildPromptPromotionRecord();

    expect(validatePromptPromotionRecord(promotion, decision)).toEqual({ ok: true, issues: [] });
  });

  it("rejects mutable external references and failed blocking gates", () => {
    const result = validatePromptPromotionRecord(
      buildPromptPromotionRecord(undefined, {
        externalImmutableReference: "tag:production",
        qualityGateResults: [
          {
            gate: "schema_compliance",
            status: "fail",
            evidenceRef: "eval_schema_compliance_20260628"
          }
        ]
      })
    );

    expect(result.ok).toBe(false);
    expect(result.issues).toContain(
      "promotion_window_extraction_core_20260628_001: externalImmutableReference must not be a mutable tag or environment alias"
    );
    expect(result.issues).toContain(
      "promotion_window_extraction_core_20260628_001: failed gate schema_compliance blocks promotion"
    );
  });
});
