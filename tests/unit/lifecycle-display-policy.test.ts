import { describe, expect, it } from "vitest";

import { lifecycleDisplayPolicy, renderPatternLifecycle } from "@persona-agent/persona-core";

describe("lifecycle display policy", () => {
  it("renders pattern lifecycle as product state instead of probability or score", () => {
    const blockedTerms = /\b(probability|confidence|score|percent|likely|unlikely)\b|%/iu;

    for (const lifecycle of ["candidate", "active", "mixed", "needs_more_evidence", "disabled"] as const) {
      const rendered = renderPatternLifecycle(lifecycle);
      expect(rendered.state).toBe(lifecycle);
      expect(rendered.label).not.toMatch(blockedTerms);
      expect(rendered.description).not.toMatch(blockedTerms);
    }
  });

  it("covers every v8 lifecycle value with stable display metadata", () => {
    expect(Object.keys(lifecycleDisplayPolicy).sort()).toEqual([
      "active",
      "candidate",
      "disabled",
      "mixed",
      "needs_more_evidence"
    ]);
    expect(renderPatternLifecycle("active")).toMatchObject({
      label: "Active",
      tone: "success"
    });
    expect(renderPatternLifecycle("needs_more_evidence")).toMatchObject({
      label: "Needs more evidence",
      tone: "warning"
    });
  });
});
