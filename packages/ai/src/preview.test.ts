// Unit tests for secret-free provider request and DeepAgent config previews.
import { describe, expect, it } from "vitest";
import { buildDeepAgentConfigPreview, buildProviderRequestPreview, ProviderPreviewError } from "./preview";

describe("provider request preview", () => {
  it("assembles a paste-ready structured-output body for the reply surface", () => {
    const preview = buildProviderRequestPreview({ surfaceId: "persona.reply.generate.v1" });
    const serialized = JSON.stringify(preview);

    expect(preview.model).toBe("<TEXT_ENDPOINT_ID>");
    // v4 default systemPrompt is the all-Chinese contract layer (087 D3).
    expect(String(preview.instructions)).toContain("全局行为契约");
    // The preview mirrors the true instructions shape: the composed persona supply is spliced
    // between systemPrompt and taskPrompt at runtime (087 §7 preview placeholder).
    expect(String(preview.instructions)).toContain("<PERSONA_SUPPLY_HERE>");
    // D4: preview effort aligned to the runtime medium tier.
    expect(preview.reasoning).toEqual({ effort: "medium" });
    expect(serialized).toContain("schema_persona_reply_generate_output_v1");
    expect(serialized).toContain("<PASTE_INPUT_JSON_HERE>");
  });

  it("honors prompt overrides passed through env (v3 rollback arm)", () => {
    const preview = buildProviderRequestPreview({
      surfaceId: "persona.reply.generate.v1",
      env: { AI_PROMPT_OVERRIDES: "persona.reply.generate.v1=prompt.persona.reply.generate.v3" }
    });

    expect(String(preview.instructions)).toContain("bounded HistoryBlock strings");
    expect(preview.preview).toMatchObject({ promptVersion: "persona-reply-generate-v3" });
  });

  it("embeds provided sample input as the user input text", () => {
    const preview = buildProviderRequestPreview({
      surfaceId: "persona.reply.generate.v1",
      sampleInput: { historyBlock: "run_1" }
    });

    expect(JSON.stringify(preview)).toContain("run_1");
  });

  it("rejects non-provider surfaces", () => {
    expect(() => buildProviderRequestPreview({ surfaceId: "profile.merge.patch.v1" })).toThrow(ProviderPreviewError);
  });

  it("never contains secrets or bearer headers", () => {
    const serialized = JSON.stringify([
      buildProviderRequestPreview({ surfaceId: "persona.reply.generate.v1" }),
      buildDeepAgentConfigPreview("deepagent.persona_chat_orchestrator.v2")
    ]);

    expect(serialized).not.toContain("Bearer");
    expect(serialized).not.toContain("TEXT_API_KEY");
    expect(serialized).not.toContain(process.env.TEXT_API_KEY ?? "no-key-set");
  });
});

describe("deepagent config preview", () => {
  it("lists exactly the seven allowlisted persona chat tool schemas (ADR-017 v2)", () => {
    const preview = buildDeepAgentConfigPreview("deepagent.persona_chat_orchestrator.v2");
    const tools = preview.tools as Array<{ name: string; type: string; strict: boolean }>;

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "emit_persona_reply_signals",
      "get_history_messages",
      "list_history_sessions",
      "list_workspace_roles",
      "search_decision_memory",
      "search_relationship_memory",
      "search_topic_memory"
    ]);
    expect(tools.every((tool) => tool.type === "function" && tool.strict)).toBe(true);
    expect(preview.maxToolRounds).toBe(6);
  });

  it("rejects unknown config ids", () => {
    expect(() => buildDeepAgentConfigPreview("deepagent.unknown.v1")).toThrow(ProviderPreviewError);
  });
});
