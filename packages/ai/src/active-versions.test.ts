// Unit tests for canonical-v1 prompt bindings and strict AI_PROMPT_OVERRIDES resolution.
import { describe, expect, it } from "vitest";
import {
  ActivePromptResolutionError,
  defaultActivePromptBindings,
  resolveActivePrompt,
  resolveActivePromptBinding
} from "./active-versions";
import { validateProviderSurfaceRegistry } from "./registry";

describe("active prompt versions", () => {
  it("resolves one canonical v1 binding for every provider prompt surface", () => {
    expect(defaultActivePromptBindings).toHaveLength(5);
    for (const binding of defaultActivePromptBindings) {
      const prompt = resolveActivePrompt(binding.surfaceId, {});
      expect(prompt.promptTemplateId).toBe(binding.promptTemplateId);
      expect(prompt.promptTemplateId).toMatch(/^prompt\..+\.v1$/u);
      expect(prompt.promptVersion).toMatch(/-v1$/u);
      expect(prompt.surfaceId).toBe(binding.surfaceId);
    }
  });

  it("keeps the final-reply input schema independent from its reset prompt version", () => {
    const binding = resolveActivePromptBinding("persona.reply.generate.v1", {});

    expect(binding).toEqual({
      surfaceId: "persona.reply.generate.v1",
      promptTemplateId: "prompt.persona.reply.generate.v1",
      inputSchemaId: "schema.persona.reply.generate.input.v3"
    });
  });

  it("accepts a same-surface override only when it names the registered canonical prompt", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v1" };

    expect(resolveActivePrompt("persona.reply.generate.v1", env).promptVersion).toBe("persona-reply-generate-v1");
    expect(resolveActivePromptBinding("persona.reply.generate.v1", env).inputSchemaId).toBe(
      "schema.persona.reply.generate.input.v3"
    );
  });

  it("fails closed for a removed pre-reset prompt identity", () => {
    const removedPromptId = ["prompt", "persona", "reply", "generate", "v4"].join(".");
    const env = { AI_PROMPT_OVERRIDES: `persona.reply.generate.v1=${removedPromptId}` };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow(ActivePromptResolutionError);
    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow("is not registered");
  });

  it("rejects unknown surface ids in overrides", () => {
    const env = { AI_PROMPT_OVERRIDES: "not.a.surface=prompt.persona.reply.generate.v1" };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow(ActivePromptResolutionError);
  });

  it("rejects unregistered future experiment prompt ids", () => {
    const futurePromptId = ["prompt", "persona", "reply", "generate", "v2"].join(".");
    const env = { AI_PROMPT_OVERRIDES: `persona.reply.generate.v1=${futurePromptId}` };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow("is not registered");
  });

  it("rejects cross-surface template overrides", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.profile.extract.section.v1" };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow("belongs to surface");
  });

  it("rejects mutable tokens in override values", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=latest" };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow("Mutable prompt reference");
  });

  it("rejects malformed override pair syntax", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1" };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow("Expected surfaceId=promptTemplateId");
  });

  it("rejects surfaces without a registered binding", () => {
    expect(() => resolveActivePrompt("workflow.trace.write.v1", {})).toThrow("has no registered active prompt binding");
  });

  it("keeps registry validation covering the default bindings", () => {
    expect(validateProviderSurfaceRegistry()).toEqual({ valid: true, issues: [] });
  });
});
