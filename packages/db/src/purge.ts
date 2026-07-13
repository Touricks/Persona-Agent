// Workspace purge coverage metadata for PersonaMemory v10 persistence tables.
export const workspaceScopedTableNames = [
  "workspace_roles",
  "source_documents",
  "source_speakers",
  "speaker_role_bindings",
  "source_speaker_binding_drafts",
  "canonical_conversation_messages",
  "import_quality_reports",
  "profile_build_runs",
  "profile_build_steps",
  "provider_traces",
  "evidence_refs",
  "observation_records",
  "person_evidence_index",
  "persona_version_commits",
  "persona_documents",
  "persona_heads",
  "persona_head_move_audits",
  "persona_profile_blocks",
  "persona_agents",
  "persona_chat_sessions",
  "persona_chat_messages",
  "persona_chat_tool_calls",
  "persona_chat_traces",
  "persona_chat_model_call_refs",
  "workspace_model_call_events",
  "workspace_model_call_capture_outbox",
  "workspace_model_call_projection_jobs",
  "workspace_model_call_projection_states",
  "workspace_model_call_retention_accumulators",
  "workflow_tool_calls",
  "trace_issues",
  "queue_outbox",
  "worker_runs",
  "proactive_message_proposals",
  "proactive_message_outbox"
] as const;

export const purgeWorkspaceTableNames = workspaceScopedTableNames;

export type WorkspaceScopedTableName = (typeof workspaceScopedTableNames)[number];
