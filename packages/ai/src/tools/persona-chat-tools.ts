// Registered tool surfaces exposed to the Persona Chat runtime.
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
    "profile.read.role_block.v1",
    "get_role_profile_block",
    "schema.profile.read.role_block.input.v1",
    "schema.profile.read.role_block.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.read.relationship_block.v1",
    "get_relationship_profile_block",
    "schema.profile.read.relationship_block.input.v1",
    "schema.profile.read.relationship_block.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "profile.read.topic_block.v1",
    "search_topic_profile_block",
    "schema.profile.read.topic_block.input.v1",
    "schema.profile.read.topic_block.output.v1",
    "@persona-memory/contracts.profileReadToolOutputSchema"
  ),
  readTool(
    "persona.chat_history.read.v1",
    "get_chat_history_block",
    "schema.persona.chat_history.read.input.v1",
    "schema.persona.chat_history.read.output.v1",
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
    "prompt.persona.reply.generate.v1",
    ["persona_chat"]
  )
] as const satisfies readonly ToolSurfaceEntry[];
