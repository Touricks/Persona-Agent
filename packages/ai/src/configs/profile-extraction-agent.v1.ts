// Registered DeepAgent config for the per-section ProfileBuild extraction agent. The loop fans out one
// call per profile section over a shared canonical payload (ADR-012 integral injection). The model-facing
// tool allowlist is the dry-run verifier plus the section-signal emitter; read_source_messages is
// registered but intentionally excluded (ADR-012 keeps pagination out of the P0 loop). Per-section
// budgets size each of the five calls; all sections share the same 'medium' reasoning effort (087 D4
// unified the tier so no section reasons harder-or-easier than another). 094 slice 1: the effort below is
// the shipped DEFAULT — the worker uniformly overrides it at runtime from PROFILE_EXTRACTION_REASONING_EFFORT
// (default medium, so an unset env reproduces this config); the per-section maxOutputTokens are unaffected.
import { SURFACE_VERSION, type DeepAgentConfigEntry } from "../types";

export const profileExtractionAgentConfigV1: DeepAgentConfigEntry = {
  configId: "deepagent.profile_extraction_agent.v1",
  agentName: "ProfileExtractionAgent",
  agentVersion: SURFACE_VERSION,
  modelRef: "TEXT_ENDPOINT_ID",
  systemPromptTemplateId: "prompt.profile.extract.section.v1",
  maxToolRounds: 8,
  toolAllowlist: ["profile.extract.verify.dryrun.v1", "profile.extract.section_signals.emit.v1"],
  runtime: "fixed",
  checkpointMode: "trace_only",
  memoryBackendMode: "postgres_product_truth",
  sectionBudgets: {
    // 087 D4: effort raised minimal/low → medium across every section. Because reasoning tokens count
    // against max_output_tokens (B4 calibration), the four sections previously at 8192 are lifted to
    // 16384 so the deeper medium reasoning does not truncate the emit output; relationship_memory was
    // already at 16384 from B4 and stays there.
    role_profile: { maxOutputTokens: 16384, reasoningEffort: "medium" },
    topic_memory: { maxOutputTokens: 16384, reasoningEffort: "medium" },
    dialogue_style: { maxOutputTokens: 16384, reasoningEffort: "medium" },
    decision_action: { maxOutputTokens: 16384, reasoningEffort: "medium" },
    relationship_memory: { maxOutputTokens: 16384, reasoningEffort: "medium" }
  }
};
