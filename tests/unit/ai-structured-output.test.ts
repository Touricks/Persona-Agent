import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createProviderTrace, parseStructuredProviderOutput } from "@persona-agent/ai";

describe("AI structured provider output", () => {
  it("validates provider JSON through the caller supplied schema", () => {
    const trace = createProviderTrace({
      provider: "ark",
      model: "demo-model",
      requestId: "req_1",
      rawText: "{\"summary\":\"Use cited evidence.\"}",
      responseName: "transfer_answer_expression",
      templateId: "transfer_answer.expression.v1",
      validationStatus: "unvalidated"
    });

    const parsed = parseStructuredProviderOutput(trace, z.object({ summary: z.string().min(1) }));

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.summary).toBe("Use cited evidence.");
    }
  });

  it("returns a schema_validation_failed result for invalid JSON", () => {
    const trace = createProviderTrace({
      provider: "ark",
      model: "demo-model",
      requestId: "req_2",
      rawText: "not json"
    });

    const parsed = parseStructuredProviderOutput(trace, z.object({ summary: z.string().min(1) }));

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe("schema_validation_failed");
    }
  });
});
