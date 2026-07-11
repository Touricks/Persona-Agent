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

  it("resolves the persona reply default to v4 with the paired v3 input schema id", () => {
    const prompt = resolveActivePrompt("persona.reply.generate.v1", {});
    const binding = resolveActivePromptBinding("persona.reply.generate.v1", {});

    expect(prompt.promptVersion).toBe("persona-reply-generate-v4");
    expect(binding.promptTemplateId).toBe("prompt.persona.reply.generate.v4");
    expect(binding.inputSchemaId).toBe("schema.persona.reply.generate.input.v3");
  });

  it("switches persona reply to the v3 rollback arm keeping the v3 input schema pairing (identity always sent)", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v3" };
    const prompt = resolveActivePrompt("persona.reply.generate.v1", env);
    const binding = resolveActivePromptBinding("persona.reply.generate.v1", env);

    expect(prompt.promptVersion).toBe("persona-reply-generate-v3");
    expect(binding.inputSchemaId).toBe("schema.persona.reply.generate.input.v3");
  });

  it("rolls persona reply back to the v3 arm and forward to v4 across env changes", () => {
    const rollbackEnv = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v3" };
    const rolledBack = resolveActivePrompt("persona.reply.generate.v1", rollbackEnv);
    expect(rolledBack.promptVersion).toBe("persona-reply-generate-v3");

    const forwardEnv = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v4" };
    const rolledForward = resolveActivePrompt("persona.reply.generate.v1", forwardEnv);
    expect(rolledForward.promptVersion).toBe("persona-reply-generate-v4");
    expect(resolveActivePromptBinding("persona.reply.generate.v1", forwardEnv).inputSchemaId).toBe(
      "schema.persona.reply.generate.input.v3"
    );

    const clearedEnv = { AI_PROMPT_OVERRIDES: "" };
    expect(resolveActivePrompt("persona.reply.generate.v1", clearedEnv).promptVersion).toBe("persona-reply-generate-v4");
  });

  it("rejects activating a retired reply prompt template through overrides (v1/v2 retired, 087 §8)", () => {
    const retiredV2 = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v2" };
    expect(() => resolveActivePrompt("persona.reply.generate.v1", retiredV2)).toThrow(ActivePromptResolutionError);
    expect(() => resolveActivePrompt("persona.reply.generate.v1", retiredV2)).toThrow("Retired prompt template");

    const retiredV1 = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v1" };
    expect(() => resolveActivePrompt("persona.reply.generate.v1", retiredV1)).toThrow("Retired prompt template");
  });

  it("leaves unrelated surfaces on their defaults when one override is set", () => {
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v3" };
    const prompt = resolveActivePrompt("profile.extract.section_signals.emit.v1", env);

    expect(prompt.promptTemplateId).toBe("prompt.profile.extract.section.v2");
  });

  it("rejects activating the retired profile-extract section v1 through overrides (095)", () => {
    const env = { AI_PROMPT_OVERRIDES: "profile.extract.section_signals.emit.v1=prompt.profile.extract.section.v1" };
    expect(() => resolveActivePrompt("profile.extract.section_signals.emit.v1", env)).toThrow(ActivePromptResolutionError);
    expect(() => resolveActivePrompt("profile.extract.section_signals.emit.v1", env)).toThrow("Retired prompt template");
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
    const env = { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.profile.extract.section.v2" };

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
