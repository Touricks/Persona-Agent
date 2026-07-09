# Data Model: PostgreSQL and Drizzle Foundation

## Table Families

| Family | Tables |
|---|---|
| Workspace and role | `workspaces`, `workspace_roles` |
| Source and canonical conversation | `source_documents`, `source_speakers`, `speaker_role_bindings`, `canonical_conversation_messages`, `import_quality_reports` |
| Profile build trace | `profile_build_runs`, `profile_build_steps`, `provider_traces`, `workflow_tool_calls` |
| Internal evidence | `evidence_refs`, `observation_records`, `person_evidence_index` |
| Persona versions | `persona_version_commits`, `persona_documents`, `persona_heads`, `persona_head_move_audits`, `persona_profile_blocks`, `persona_agents` |
| Chat and trace | `persona_chat_sessions`, `persona_chat_messages`, `persona_chat_tool_calls`, `persona_chat_traces`, `trace_issues` |
| Queue and worker | `queue_outbox`, `worker_runs` |
| Future proactive | `proactive_message_proposals`, `proactive_message_outbox` |

## Required Migration Proof

- Every Drizzle table must have a matching `CREATE TABLE` statement in the initial migration.
- Every workspace-scoped table must have `workspace_id` and purge coverage, except `workspaces` which is the purge root.
- SQL migration must include table comments for the documented table inventory.
- Representative indexes and constraints from the architecture document must be present.
