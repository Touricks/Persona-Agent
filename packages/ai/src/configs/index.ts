// Assembles the ordered DeepAgent config registry.
import type { DeepAgentConfigEntry } from "../types";
import { personaChatOrchestratorConfigV1 } from "./persona-chat-orchestrator.v1";
import { profileBuildWorkflowConfigV1 } from "./profile-build-workflow.v1";
import { profileExtractionAgentConfigV1 } from "./profile-extraction-agent.v1";

export const deepAgentConfigs: readonly DeepAgentConfigEntry[] = [
  personaChatOrchestratorConfigV1,
  profileBuildWorkflowConfigV1,
  profileExtractionAgentConfigV1
] as const;
