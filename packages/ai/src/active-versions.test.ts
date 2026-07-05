// Unit tests for active prompt bindings and strict AI_PROMPT_OVERRIDES resolution.
import { describe, expect, it } from "vitest";
import {
  ActivePromptResolutionError,
  defaultActivePromptBindings,
  resolveActivePrompt,
  resolveActivePromptBinding
} from "./active-versions";
import { validateProviderSurfaceRegistry } from "./registry";

describe("active prompt versions", () => {
  it("resolves default bindings for every bound surface", () => {
    for (const binding of defaultActivePromptBindings) {
      const prompt = resolveActivePrompt(binding.surfaceId, {});
      expect(prompt.promptTemplateId).toBe(binding.promptTemplateId);
      expect(prompt.surfaceId).toBe(binding.surfaceId);
    }
  });

  it("switches persona reply to v2 with the paired input schema id", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v2" };
    const prompt = resolveActivePrompt("persona.reply.generate.v1", env);
    const binding = resolveActivePromptBinding("persona.reply.generate.v1", env);

    expect(prompt.promptVersion).toBe("persona-reply-generate-v2");
    expect(binding.inputSchemaId).toBe("schema.persona.reply.generate.input.v2");
  });

  it("leaves unrelated surfaces on their defaults when one override is set", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v2" };
    const prompt = resolveActivePrompt("profile.extract.section_signals.emit.v1", env);

    expect(prompt.promptTemplateId).toBe("prompt.profile.extract.section.v1");
  });

  it("rejects unknown surface ids in overrides", () => {
    const env = { AI_PROMPT_OVERRIDES: "not.a.surface=prompt.persona.reply.generate.v2" };

    expect(() => resolveActivePrompt("persona.reply.generate.v1", env)).toThrow(ActivePromptResolutionError);
  });

  it("rejects unregistered prompt template ids in overrides", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v9" };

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
