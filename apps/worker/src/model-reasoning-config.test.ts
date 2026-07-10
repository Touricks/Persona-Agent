// Unit tests for the 092 slice 1 reasoning/thinking env loaders: defaults reproduce 091/D4 behavior, a
// whitelisted override is honored, and any out-of-whitelist value throws so a typo fails worker startup.
import { expect, test } from "vitest";
import {
  loadPersonaChatReplyReasoningEffort,
  loadPersonaChatRetrievalThinking,
  loadProfileExtractionReasoningEffort,
  loadProfileExtractionThinking,
  loadProfileMergeReasoningEffort
} from "./model-reasoning-config";

test("reasoning-effort loaders default to the 091/D4 medium tier and honor whitelisted overrides", () => {
  expect(loadProfileExtractionReasoningEffort({})).toBe("medium");
  expect(loadProfileMergeReasoningEffort({})).toBe("medium");
  expect(loadPersonaChatReplyReasoningEffort({})).toBe("medium");

  expect(loadProfileExtractionReasoningEffort({ PROFILE_EXTRACTION_REASONING_EFFORT: "low" })).toBe("low");
  expect(loadProfileMergeReasoningEffort({ PROFILE_MERGE_REASONING_EFFORT: "high" })).toBe("high");
  expect(loadPersonaChatReplyReasoningEffort({ PERSONA_CHAT_REPLY_REASONING_EFFORT: "minimal" })).toBe("minimal");
});

test("thinking loaders default to the 091/D4 posture and honor enabled|disabled overrides", () => {
  // Extraction tool loop defaults to enabled (091/D4); chat retrieval loop defaults to disabled.
  expect(loadProfileExtractionThinking({})).toBe("enabled");
  expect(loadPersonaChatRetrievalThinking({})).toBe("disabled");

  expect(loadProfileExtractionThinking({ PROFILE_EXTRACTION_THINKING: "disabled" })).toBe("disabled");
  expect(loadPersonaChatRetrievalThinking({ PERSONA_CHAT_RETRIEVAL_THINKING: "enabled" })).toBe("enabled");
});

test("an out-of-whitelist reasoning-effort value fails startup", () => {
  expect(() => loadProfileExtractionReasoningEffort({ PROFILE_EXTRACTION_REASONING_EFFORT: "ultra" })).toThrow(
    /PROFILE_EXTRACTION_REASONING_EFFORT/u
  );
  expect(() => loadProfileMergeReasoningEffort({ PROFILE_MERGE_REASONING_EFFORT: "" })).not.toThrow();
});

test("an out-of-whitelist thinking value fails startup", () => {
  expect(() => loadProfileExtractionThinking({ PROFILE_EXTRACTION_THINKING: "on" })).toThrow(/PROFILE_EXTRACTION_THINKING/u);
  expect(() => loadPersonaChatRetrievalThinking({ PERSONA_CHAT_RETRIEVAL_THINKING: "yes" })).toThrow(
    /PERSONA_CHAT_RETRIEVAL_THINKING/u
  );
});
