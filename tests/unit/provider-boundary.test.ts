import { z } from "zod";
import { describe, expect, test } from "vitest";

import { createProviderTrace, parseStructuredProviderOutput } from "@persona-agent/persona-core";

describe("LLM provider boundary", () => {
  test("structured provider output validates JSON through a caller-provided schema", () => {
    const trace = createProviderTrace({
      provider: "ark",
      model: "demo-model",
      requestId: "req_1",
      rawText: "{\"answerMode\":\"bounded\"}"
    });

    const result = parseStructuredProviderOutput(
      trace,
      z.object({
        answerMode: z.literal("bounded")
      })
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.answerMode).toBe("bounded");
    }
  });
});
