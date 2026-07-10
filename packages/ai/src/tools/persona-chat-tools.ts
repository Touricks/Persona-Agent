// Registered tool surfaces exposed to the Persona Chat runtime (ADR-017 tool surface v2): the
// retrieval-loop whitelist is exactly list_workspace_roles + three unified search_*_memory tools +
// the history pair + the emit_persona_reply_signals exit; role_profile/dialogue_style direct reads
// left the tool surface (the orchestrator fetches them deterministically before the loop for the
// Voice-Core identity).
import type { ToolSurfaceEntry } from "../types";
import { policyTool, providerTool, readTool } from "./factories";

export const personaChatToolSurfaces = [
  readTool(
    "profile.read.workspace_roles.v1",
    "list_workspace_roles",
    "schema.profile.read.workspace_roles.input.v1",
    "schema.profile.read.workspace_roles.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.search.relationship_memory.v1",
    "search_relationship_memory",
    "schema.profile.search.relationship_memory.input.v1",
    "schema.profile.search.relationship_memory.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.search.topic_memory.v1",
    "search_topic_memory",
    "schema.profile.search.topic_memory.input.v1",
    "schema.profile.search.topic_memory.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.search.decision_memory.v1",
    "search_decision_memory",
    "schema.profile.search.decision_memory.input.v1",
    "schema.profile.search.decision_memory.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "persona.chat_sessions.list.v1",
    "list_history_sessions",
    "schema.persona.chat_sessions.list.input.v1",
    "schema.persona.chat_sessions.list.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "persona.chat_messages.read.v1",
    "get_history_messages",
    "schema.persona.chat_messages.read.input.v1",
    "schema.persona.chat_messages.read.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  policyTool(
    "persona.reply_status.assess.v1",
    "assess_persona_reply_status",
    "schema.persona.reply_status.assess.input.v1",
    "schema.persona.reply_status.assess.output.v1",
    "@persona-memory/contracts.replyStatusDecisionSchema"
  ),
  policyTool(
    "persona.reply_signals.emit.v1",
    "emit_persona_reply_signals",
    "schema.persona.reply_signals.emit.input.v1",
    "schema.persona.reply_signals.emit.output.v1",
    "@persona-memory/contracts.personaReplySignalsSchema"
  ),
  providerTool(
    "persona.reply.generate.v1",
    "generate_persona_reply",
    "schema.persona.reply.generate.input.v1",
    "schema.persona.reply.generate.output.v1",
    "@persona-memory/contracts.personaChatFinalOutputSchema",
    "prompt.persona.reply.generate.v4",
    ["persona_chat"]
  )
] as const satisfies readonly ToolSurfaceEntry[];
