// Registered DeepAgent config for the Persona Chat orchestrator runtime over the ADR-017 tool
// surface v2 (seven-tool loop whitelist: roles + three unified search tools + the history pair +
// the emit exit; identity sections are orchestrator-injected, never loop-fetched). This is the
// sole current v2 tool/config identity; its prompt binding is the independent canonical v1.
import { SURFACE_VERSION, type DeepAgentConfigEntry } from "../types";

export const personaChatOrchestratorConfigV2: DeepAgentConfigEntry = {
  configId: "deepagent.persona_chat_orchestrator.v2",
  agentName: "PersonaChatOrchestrator",
  agentVersion: SURFACE_VERSION,
  modelRef: "TEXT_ENDPOINT_ID",
  systemPromptTemplateId: "prompt.persona.chat_agent.system.v1",
  maxToolRounds: 6,
  toolAllowlist: [
    "profile.read.workspace_roles.v1",
    "profile.search.relationship_memory.v1",
    "profile.search.topic_memory.v1",
    "profile.search.decision_memory.v1",
    "persona.chat_sessions.list.v1",
    "persona.chat_messages.read.v1",
    "persona.reply_signals.emit.v1"
  ],
  runtime: "fixed",
  recentHistoryTurnsInjected: 10,
  memoryBackendMode: "postgres_product_truth",
  checkpointMode: "trace_only"
};
