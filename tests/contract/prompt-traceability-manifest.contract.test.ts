import { describe, expect, it } from "vitest";

import { validateTraceabilityManifest } from "@persona-agent/provider-surface";
import { buildTraceabilityManifest } from "../helpers/prompt-migration-governance.js";

describe("prompt traceability manifest contract", () => {
  it("accepts replay metadata that resolves local prompt artifacts", () => {
    expect(validateTraceabilityManifest(buildTraceabilityManifest())).toEqual({ ok: true, issues: [] });
  });

  it("requires promotion trace fields and immutable external references", () => {
    const result = validateTraceabilityManifest(
      buildTraceabilityManifest(undefined, {
        externalImmutableReference: "env:production",
        traceFields: ["providerSurfaceId", "promptTemplateId", "jsonSchemaId", "schemaVersion", "policyVersion"]
      })
    );

    expect(result.ok).toBe(false);
    expect(result.issues).toContain(
      "window_extraction.core: externalImmutableReference must not be a mutable tag or environment alias"
    );
    expect(result.issues).toContain("window_extraction.core: promoted manifests must include promotionId in traceFields");
  });
});
