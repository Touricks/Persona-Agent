// Central loader for the reasoning-effort / thinking env overrides (094 slice 1). Each hardcoded model
// tier from 091/D4 is turned into an env knob whose DEFAULT equals the current D4 behavior, so an unset
// environment reproduces the shipped behavior byte-for-byte and only an explicit override changes it.
// The loaders validate against the ai package whitelist and throw on invalid input (mirrors the runtime
// switches in dev-worker.ts) so a typo fails worker startup instead of silently degrading a model call.
// dev-worker.ts calls these once and injects the results into the provider/model constructors; nothing
// downstream reads process.env for these values, keeping the config source single.
import { reasoningEffortLevels, type ReasoningEffort } from "@persona-memory/ai";

export type ThinkingMode = "enabled" | "disabled";

// Parses a reasoning-effort env value against the minimal|low|medium|high whitelist, using the default
// when unset/empty and throwing on any out-of-whitelist value.
function loadReasoningEffortEnv(
  env: Record<string, string | undefined>,
  name: string,
  defaultValue: ReasoningEffort
): ReasoningEffort {
  const raw = env[name];
  if (raw === undefined || raw.length === 0) {
    return defaultValue;
  }
  if ((reasoningEffortLevels as readonly string[]).includes(raw)) {
    return raw as ReasoningEffort;
  }

  throw new Error(`Invalid ${name} '${raw}'. Expected one of ${reasoningEffortLevels.join("|")}.`);
}

// Parses a thinking env value against the enabled|disabled whitelist, using the default when unset/empty
// and throwing on any other value.
function loadThinkingEnv(env: Record<string, string | undefined>, name: string, defaultValue: ThinkingMode): ThinkingMode {
  const raw = env[name];
  if (raw === undefined || raw.length === 0) {
    return defaultValue;
  }
  if (raw === "enabled" || raw === "disabled") {
    return raw;
  }

  throw new Error(`Invalid ${name} '${raw}'. Expected enabled or disabled.`);
}

// Reasoning effort for the fixed profile-extraction structured-JSON call (default medium, 091/D4).
export function loadProfileExtractionReasoningEffort(env: Record<string, string | undefined> = process.env): ReasoningEffort {
  return loadReasoningEffortEnv(env, "PROFILE_EXTRACTION_REASONING_EFFORT", "medium");
}

// Thinking posture for the profile-build extraction tool loop (default enabled, 091/D4).
export function loadProfileExtractionThinking(env: Record<string, string | undefined> = process.env): ThinkingMode {
  return loadThinkingEnv(env, "PROFILE_EXTRACTION_THINKING", "enabled");
}

// Reasoning effort for the LLM profile-merge decision call (default medium, 091/D4).
export function loadProfileMergeReasoningEffort(env: Record<string, string | undefined> = process.env): ReasoningEffort {
  return loadReasoningEffortEnv(env, "PROFILE_MERGE_REASONING_EFFORT", "medium");
}

// Reasoning effort for the Persona Chat final-reply call (default medium, 091/D4).
export function loadPersonaChatReplyReasoningEffort(env: Record<string, string | undefined> = process.env): ReasoningEffort {
  return loadReasoningEffortEnv(env, "PERSONA_CHAT_REPLY_REASONING_EFFORT", "medium");
}

// Thinking posture for the Persona Chat retrieval tool loop (default disabled, 091/D4).
export function loadPersonaChatRetrievalThinking(env: Record<string, string | undefined> = process.env): ThinkingMode {
  return loadThinkingEnv(env, "PERSONA_CHAT_RETRIEVAL_THINKING", "disabled");
}
