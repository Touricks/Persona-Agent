import { describe, expect, it } from "vitest";

import {
  validateMigrationDecisionRecord,
  validatePromptPromotionRecord,
  validateTraceabilityManifest
} from "@persona-agent/provider-surface";
import {
  buildMigrationDecisionRecord,
  buildPromptPromotionRecord,
  buildTraceabilityManifest
} from "../helpers/prompt-migration-governance.js";

describe("prompt migration governance contracts", () => {
  it("accepts valid migration decision, promotion, and traceability records", () => {
    const decision = buildMigrationDecisionRecord();
    const promotion = buildPromptPromotionRecord();
    const manifest = buildTraceabilityManifest();

    expect(validateMigrationDecisionRecord(decision)).toEqual({ ok: true, issues: [] });
    expect(validatePromptPromotionRecord(promotion, decision)).toEqual({ ok: true, issues: [] });
    expect(validateTraceabilityManifest(manifest)).toEqual({ ok: true, issues: [] });
  });

  it("rejects records that carry secrets or raw conversation text", () => {
    const decision = buildMigrationDecisionRecord("window_extraction.core", {
      riskSummary: "Bearer secret-token would be copied into the record."
    });
    const promotion = buildPromptPromotionRecord(undefined, {
      releaseNotes: "Contains raw conversation text from a user transcript."
    });

    expect(validateMigrationDecisionRecord(decision).issues).toContain(
      "window_extraction.core: migration decision must not include secrets or raw conversation text"
    );
    expect(validatePromptPromotionRecord(promotion).issues).toContain(
      "promotion_window_extraction_core_20260628_001: promotion record must not include secrets or raw conversation text"
    );
  });
});
