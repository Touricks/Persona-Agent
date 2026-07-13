// Canonical-v1 reset acceptance: identities change while the pre-cutover effective bytes stay frozen.
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultActivePromptBindings, resolveActivePrompt } from "./active-versions";
import { providerPromptTemplates } from "./prompts";
import { profileSectionGuidance } from "./prompts/profile-extract-section.v1";
import type { SurfaceId } from "./types";

type PromptHashes = Readonly<{
  systemHash: string;
  taskHash: string;
  contentHash: string;
  exampleRefsHash: string;
}>;

const expectedPromptHashes: Partial<Record<SurfaceId, PromptHashes>> = {
  "profile.extract.section_signals.emit.v1": {
    systemHash: "05e3a42fb387225d704d0f59f5ff24c094af6f2468637772bfa84606650fd759",
    taskHash: "ea67b9300bceb8457418e8db9d1b5d703d68e583fb3f74c6e361d00ff70fa784",
    contentHash: "f0072185139475c7130ae9164d35f59cae0620b7ca507fb4dce12ac4f909a4d2",
    exampleRefsHash: "75d665d4ffaff6a3eb18b2f9ff349202405c54b45ea83128b3a1e18040a37b6e"
  },
  "profile.merge.patch.v1": {
    systemHash: "c33e0eeb0a319c8a51d9cd982363a44230dff0247e8e0b881ee3ba8049a7923c",
    taskHash: "d71818f296389b4708fa3eb403e0ef8dc7ff8bc74283020687f5939dd262f271",
    contentHash: "b51fba76928ac11896aadcd704b7125a68232d0a1e7f62a9d859cafa2da44502",
    exampleRefsHash: "c84ace8102c7cc4293889d59db7967179dff64d98eec1b60c842377d007b4a42"
  },
  "persona.reply.generate.v1": {
    systemHash: "95b44f033f48ae09888140eb4d3f1c3f2f4c04b626ec54eff201c1c92ca756dd",
    taskHash: "6d2ac3d9791aa5e58edce7117e6162d2f6f466273de05cbf2bd0d048cee308d5",
    contentHash: "456324ff69cb2753c6cd9def8dd4834872fcf476ba641d94fdf060ba891d3f44",
    exampleRefsHash: "9a1c9df89b29eecdb271269bda2952e6520ff35007fe8fe580adabeaf74778b6"
  },
  "persona.reply_signals.emit.v1": {
    systemHash: "bd75c54e2513a8fb42106881be6f7671576ab2633b98258d86bd8a026caee413",
    taskHash: "ada29d5a6df3e67e121de09280f7a75bf972e7373888d33fafda2676790ac87f",
    contentHash: "fbdac2b8ba931155566529a6cb0e3875352b2ab72e1ddfa56f9ef9e1155c3690",
    exampleRefsHash: "fe93623d5b317e1ad120f6a0610c9214b8d327a86835f85b85ff9ab792391ea5"
  },
  "persona.chat_session.summarize.v1": {
    systemHash: "092f685f46652e937a5ace0e36876bf8c9ad1bf768b1249c087833584395c644",
    taskHash: "713c40f24d1e411c9d04fa9ee77736c3057a1ea4d753e78bddf99209ae160c06",
    contentHash: "1781db1bec6a06d450d591a05f0aabfd1396c8b69d7e9b5bc37529906180bfca",
    exampleRefsHash: "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945"
  }
};

const expectedGuidanceHashes = {
  role_profile: "352a155d5f1c6273b094023b97dcd7d7ac966681e310c4aa2b1317038afb0506",
  dialogue_style: "8dc55c94f98afc64afb3f0a79e31039b3599e85dc02ff332856da88da18b4ea3",
  decision_action: "d634676d80ff30542d1fa2c42330a4e53a6c85b2293674bf546b418289ee8526",
  relationship_memory: "8a17783747edec01cef941e601e5a327146e00826c7f799bc9e195d9a2dc818c",
  topic_memory: "b7670486a7c24ee6b4b8434b7b298fc31d1d28bdd6546734e20c93a4613f3780"
} as const;

describe("canonical prompt v1 baseline", () => {
  it("registers exactly one canonical v1 prompt for every provider prompt surface", () => {
    expect(providerPromptTemplates).toHaveLength(5);
    expect(new Set(providerPromptTemplates.map((prompt) => prompt.surfaceId)).size).toBe(5);
    for (const prompt of providerPromptTemplates) {
      expect(prompt.promptTemplateId).toMatch(/^prompt\..+\.v1$/u);
      expect(prompt.promptVersion).toMatch(/-v1$/u);
    }
  });

  it("physically retains only the canonical prompt sources and shared contract", () => {
    expect(readdirSync(new URL("./prompts/", import.meta.url)).sort()).toEqual([
      "index.ts",
      "persona-chat-agent-system.v1.ts",
      "persona-chat-global-contract.v1.ts",
      "persona-chat-session-summarize.v1.ts",
      "persona-reply-generate.v1.ts",
      "profile-extract-section.v1.ts",
      "profile-merge-patch.v1.ts"
    ]);
  });

  it("preserves every pre-cutover current effective prompt byte-for-byte under its v1 identity", () => {
    for (const binding of defaultActivePromptBindings) {
      const prompt = resolveActivePrompt(binding.surfaceId, {});
      const expected = expectedPromptHashes[binding.surfaceId];
      expect(expected).toBeDefined();
      expect({
        systemHash: sha256(prompt.systemPrompt),
        taskHash: sha256(prompt.taskPrompt),
        contentHash: sha256(`${prompt.systemPrompt}\n\n${prompt.taskPrompt}`),
        exampleRefsHash: sha256(JSON.stringify(prompt.exampleRefs))
      }).toEqual(expected);
    }
  });

  it("preserves the current extraction guidance bytes under canonical v1", () => {
    expect(Object.fromEntries(Object.entries(profileSectionGuidance).map(([section, guidance]) => [section, sha256(guidance)]))).toEqual(
      expectedGuidanceHashes
    );
  });
});

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}
