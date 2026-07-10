// Unit tests for the shared model-call trace formatting helpers.
import { describe, expect, test } from "vitest";
import { formatModelCallTokenUsage, hasModelCallTokenUsage, modelCallPayloadTexts } from "./model-call-format";

describe("formatModelCallTokenUsage", () => {
  test("reads Ark Responses usage fields including reasoning tokens", () => {
    const usage = formatModelCallTokenUsage({
      input_tokens: 1200,
      output_tokens: 340,
      total_tokens: 1540,
      output_tokens_details: { reasoning_tokens: 256 }
    });

    expect(usage).toEqual({ promptTokens: 1200, completionTokens: 340, reasoningTokens: 256, totalTokens: 1540 });
    expect(hasModelCallTokenUsage(usage)).toBe(true);
  });

  test("falls back to Chat-Completions aliases and coerces numeric strings", () => {
    const usage = formatModelCallTokenUsage({ prompt_tokens: "10", completion_tokens: "5", reasoning_tokens: 3 });

    expect(usage).toEqual({ promptTokens: 10, completionTokens: 5, reasoningTokens: 3 });
  });

  test("returns an empty record when usage is absent", () => {
    const usage = formatModelCallTokenUsage(undefined);

    expect(usage).toEqual({});
    expect(hasModelCallTokenUsage(usage)).toBe(false);
  });
});

describe("modelCallPayloadTexts", () => {
  test("combines request instructions with input JSON and extracts response output_text", () => {
    const texts = modelCallPayloadTexts({
      request: { instructions: "You are a persona.", input: [{ role: "user", content: [{ type: "input_text", text: "hi" }] }] },
      response: { output: [{ content: [{ type: "output_text", text: "hello there" }] }] }
    });

    expect(texts.prompt).toContain("You are a persona.");
    expect(texts.prompt).toContain("input_text");
    expect(texts.output).toBe("hello there");
    expect(texts.promptTruncated).toBe(false);
    expect(texts.outputTruncated).toBe(false);
  });

  test("falls back to raw response JSON when there is no output_text", () => {
    const texts = modelCallPayloadTexts({ request: { input: { q: 1 } }, response: { status: "incomplete" } });

    expect(texts.output).toContain("incomplete");
  });

  test("surfaces the error block when present and no response", () => {
    const texts = modelCallPayloadTexts({ request: {}, error: { name: "ProviderError", message: "boom" } });

    expect(texts.output).toBeUndefined();
    expect(texts.error).toContain("boom");
  });
});
