import { describe, expect, it } from "vitest";

import { evaluateNumericContent, numericContentGuardPolicy } from "@persona-agent/persona-core";

describe("v8 numeric content guard", () => {
  it("rejects non-evidence numbers, frequency claims, and stability claims", () => {
    expect(evaluateNumericContent({ text: "他 80% 情况下会优先证据。" })).toMatchObject({ ok: false });
    expect(evaluateNumericContent({ text: "他经常选择关系修复。" })).toMatchObject({ ok: false });
    expect(evaluateNumericContent({ text: "他长期稳定地重视边界。" })).toMatchObject({ ok: false });
  });

  it("allows quoted numbers and system computed counts", () => {
    expect(
      evaluateNumericContent({
        text: "用户原话：“预算 500 以内。”",
        quotedSegments: ["预算 500 以内"]
      })
    ).toMatchObject({ ok: true });

    expect(
      evaluateNumericContent({
        text: "系统统计：3 个独立证据组，2 份 source document。",
        allowSystemComputedNumbers: true
      })
    ).toMatchObject({ ok: true });

    expect(numericContentGuardPolicy.allowedNumbers).toContain("commit_number");
  });
});
