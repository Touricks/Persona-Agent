// Registered DeepAgent config for the per-section ProfileBuild extraction agent. The loop fans out one
// call per profile section over a shared canonical payload (ADR-012 integral injection). The model-facing
// tool allowlist is the dry-run verifier plus the section-signal emitter; read_source_messages is
// registered but intentionally excluded (ADR-012 keeps pagination out of the P0 loop). Per-section
// budgets size each of the five calls; fail-fast sections use minimal reasoning effort.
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
    role_profile: { maxOutputTokens: 8192, reasoningEffort: "minimal" },
    topic_memory: { maxOutputTokens: 8192, reasoningEffort: "minimal" },
    dialogue_style: { maxOutputTokens: 8192, reasoningEffort: "low" },
    decision_action: { maxOutputTokens: 8192, reasoningEffort: "low" },
    // B4 calibration on the real genshin-multisource baseline: relationship extraction over a
    // 1450-message source overruns 8192 output tokens (provider returns status 'incomplete' — the
    // reasoning tokens of effort 'low' count against max_output_tokens), so this domain gets a
    // doubled budget while the other four stay at 8192 (their observed usage peaked ≈6k).
    relationship_memory: { maxOutputTokens: 16384, reasoningEffort: "low" }
  }
};
