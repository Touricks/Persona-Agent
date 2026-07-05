// Registered DeepAgent config for the Persona Chat orchestrator runtime.
import { SURFACE_VERSION, type DeepAgentConfigEntry } from "../types";

export const personaChatOrchestratorConfigV1: DeepAgentConfigEntry = {
  configId: "deepagent.persona_chat_orchestrator.v1",
  agentName: "PersonaChatOrchestrator",
  agentVersion: SURFACE_VERSION,
  modelRef: "TEXT_ENDPOINT_ID",
  systemPromptTemplateId: "prompt.persona.chat_agent.system.v1",
  maxToolRounds: 6,
  toolAllowlist: [
    "profile.read.workspace_roles.v1",
    "profile.read.role_block.v1",
    "profile.read.relationship_block.v1",
    "profile.read.topic_block.v1",
    "persona.chat_history.read.v1",
    "persona.reply_signals.emit.v1"
  ],
  runtime: "fixed",
  recentHistoryTurnsInjected: 10,
  memoryBackendMode: "postgres_product_truth",
  checkpointMode: "trace_only"
};
