# Architecture 02: PostgreSQL Persistence Standard

Status: current (audited 2026-07-06); memory layout v12 per ADR-019 — migration inventory evolves in packages/db
Scope: Postgres, Drizzle schema, migrations, repositories, transactions, purge, retention, and table-level ownership.

## 1. Purpose

The persistence layer turns the PRD into durable, queryable, auditable product state. In v10, Postgres is the P0 product truth for roles, source metadata, profile build runs, persona versions, PersonaDocuments, PersonaHeads, chat sessions, chat traces, and durable queue outbox.

Redis/BullMQ is not durable product truth. DeepAgent state is not product truth. Local `.persona/traces/` trace artifacts and `.persona/documents/` test/template documents are not product truth.

## 2. Major changes from v8/v9 persistence

| Old design | v10 design |
|---|---|
| `people` / `PersonEntity` as primary product identity | `workspace_roles` as product role registry. |
| `AnalysisLens` as P0 product flow | `ProfileBuildScope` + role class policy. |
| `PersonaSnapshot` and `PersonaDocument` both product-visible | `persona_documents` is snapshot content; optional internal blocks only. |
| restore creates commit | restore moves `persona_heads.active_commit_id` and writes `persona_head_move_audits`. |
| `EvidenceGap[]` and `answer_evidence_gaps` | removed from P0 product persistence; use warnings/trace/issues. |
| `PersonaAnswerMode` saved on answer | tool-owned `PersonaReplyStatus` saved on chat trace/message. |
| `/test` audit tables/surfaces | Trace Console reads persisted workflow/tool traces; no manual DTO builder. |

## 3. Table inventory

Every workspace-scoped table includes `workspace_id`, a workspace index, and purge behavior.

| Table | Purpose | Mutability | P0/P1 |
|---|---|---|---|
| `workspaces` | Tenant/workspace boundary. | Metadata mutable. | P0 |
| `workspace_roles` | Cross-source roles with `target/context/other`. | Display/profile class mutable by user. | P0 |
| `source_documents` | Uploaded or agent-chat source metadata and retention. | Status mutable; identity immutable. | P0 |
| `source_speakers` | Speaker labels parsed per source. | Immutable after parse. | P0 |
| `speaker_role_bindings` | Per-source speaker to workspace role/unknown/ignore. | Append/version or status mutable. | P0 |
| `canonical_conversation_messages` | Normalized messages during build and retained only by policy. | Immutable; may be purged after merge. | P0 |
| `import_quality_reports` | Parse/import quality results. | Replace by version/run. | P0 |
| `profile_build_runs` | Top-level profile build workflow run. | Status mutable. | P0 |
| `profile_build_steps` | Workflow step trace and summaries. | Append-only. | P0 |
| `provider_traces` | Provider/LLM request/output audit. | Append/status update only. | P0 |
| `evidence_refs` | Optional verified quote refs when source retained or trace requires. | Immutable; retention-bound. | Internal P0 |
| `observation_records` | Optional verified observations used during merge/debug. | Immutable; retention-bound. | Internal P0 |
| `person_evidence_index` | Optional query index for verified observations. | Rebuildable. | Internal P0 |
| `persona_version_commits` | Version metadata for target role PersonaDocument. | Immutable. | P0 |
| `persona_documents` | Commit-pinned five-domain profile snapshot content. | Immutable for commit. | P0 |
| `persona_heads` | Active PersonaDocument pointer per target role. | Mutable only in transaction/audit. | P0 |
| `persona_head_move_audits` | Restore/head movement audit. | Append-only. | P0 |
| `persona_profile_blocks` | Preformatted string blocks for profile tools. | Rebuildable from PersonaDocument. | P0 |
| `persona_agents` | Target role chat-contact object. | Metadata mutable. | P0/P1 |
| `persona_chat_sessions` | User-agent chat thread. | Metadata mutable. | P0 |
| `persona_chat_messages` | Chat messages. | Immutable after write. | P0 |
| `persona_chat_tool_calls` | Toolcall trace for profile tools, status tool, workflow tools. | Append-only. | P0 |
| `persona_chat_traces` | Chat generation trace. | Immutable after save. | P0 |
| `workflow_tool_calls` | Profile build/workflow tool calls. | Append-only. | P0 |
| `trace_issues` | Trace Console issues/warnings. | Append-only. | P0 |
| `queue_outbox` | Durable work publication intent. | Payload immutable; status mutable. | P0 |
| `worker_runs` | Worker execution attempts. | Append/status update. | P0 |
| `proactive_message_proposals` | Future proactive message candidates. | P1. | P1 |
| `proactive_message_outbox` | Future approved proactive delivery. | P1. | P1 |

## 4. SQL table design

The SQL below is target DDL. Implementations may split JSONB into normalized tables later, but must preserve the documented meaning and constraints.

### 4.1 Workspaces and roles

```sql
CREATE TABLE workspaces (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE workspaces IS 'Tenant/workspace boundary for all PersonaMemory product state.';

CREATE TABLE workspace_roles (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]'::jsonb,
  profile_class text NOT NULL CHECK (profile_class IN ('target','context','other')),
  role_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, display_name)
);
CREATE INDEX workspace_roles_workspace_idx ON workspace_roles(workspace_id);
CREATE INDEX workspace_roles_class_idx ON workspace_roles(workspace_id, profile_class);
COMMENT ON TABLE workspace_roles IS 'Workspace-level role registry. profile_class is profile participation policy, not identity fact.';
COMMENT ON COLUMN workspace_roles.profile_class IS 'target owns PersonaDocument/Agent; context can appear in target RelationshipMemory; other excluded.';
```

Ownership:

| Column | Owner | Comment |
|---|---|---|
| `id` | db | Generated by repository. |
| `workspace_id` | API/db | Request context. |
| `display_name`, `aliases` | user_action | May use suggestions, but user confirms. |
| `profile_class` | user_action/policy | Never model-authored as fact. |
| `role_metadata` | API | UI metadata only. |

### 4.2 Source and canonical conversation

```sql
CREATE TABLE source_documents (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_kind text NOT NULL CHECK (source_kind IN ('uploaded_conversation','agent_chat_transcript')),
  filename text,
  raw_text_hash text NOT NULL,
  storage_uri text,
  retention_policy text NOT NULL CHECK (retention_policy IN ('discard_after_successful_merge','retain_until_user_deletes','retain_for_debug_window')),
  parse_status text NOT NULL CHECK (parse_status IN ('pending','parsed','warning','failed')),
  lifecycle_status text NOT NULL CHECK (lifecycle_status IN ('staged','building','merged','discarded','failed')),
  source_manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX source_documents_workspace_idx ON source_documents(workspace_id, created_at DESC);
CREATE INDEX source_documents_kind_idx ON source_documents(workspace_id, source_kind);
COMMENT ON TABLE source_documents IS 'Conversation source metadata. Raw text may be discarded after successful merge depending on retention_policy.';
COMMENT ON COLUMN source_documents.storage_uri IS 'Optional object-store/local reference; not product truth after discard.';

CREATE TABLE source_speakers (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  source_speaker_label text NOT NULL,
  sample_text text,
  message_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id, source_speaker_label)
);
CREATE INDEX source_speakers_workspace_idx ON source_speakers(workspace_id);
COMMENT ON TABLE source_speakers IS 'Document-local speaker labels parsed from one conversation source.';

CREATE TABLE speaker_role_bindings (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  source_speaker_id text NOT NULL REFERENCES source_speakers(id) ON DELETE CASCADE,
  workspace_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('bind_existing','create_new','unknown','ignore')),
  status text NOT NULL CHECK (status IN ('suggested','confirmed','rejected')),
  confirmed_by_user boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id, source_speaker_id, status)
);
CREATE INDEX speaker_bindings_workspace_source_idx ON speaker_role_bindings(workspace_id, source_document_id);
CREATE INDEX speaker_bindings_role_idx ON speaker_role_bindings(workspace_id, workspace_role_id);
COMMENT ON TABLE speaker_role_bindings IS 'Per-source speaker binding to workspace role, unknown, or ignore. Binding does not create profile facts by itself.';

CREATE TABLE canonical_conversation_messages (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  source_message_id text NOT NULL,
  order_index integer NOT NULL,
  timestamp timestamptz,
  source_speaker_label text NOT NULL,
  text text NOT NULL,
  reply_to jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_span jsonb NOT NULL DEFAULT '{}'::jsonb,
  parser_quality text CHECK (parser_quality IN ('exact','normalized','warning')),
  message_type text NOT NULL CHECK (message_type IN ('human_message','system_message','attachment_marker','unknown')),
  retention_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id, source_message_id)
);
CREATE INDEX canonical_messages_workspace_source_idx ON canonical_conversation_messages(workspace_id, source_document_id, order_index);
COMMENT ON TABLE canonical_conversation_messages IS 'Normalized conversation messages used for profile build. May be discarded after merge by retention policy.';
```

### 4.3 Import and profile build trace

```sql
CREATE TABLE import_quality_reports (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  report jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id)
);
COMMENT ON TABLE import_quality_reports IS 'Import/parser quality report shown to user and Trace Console.';

CREATE TABLE profile_build_runs (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_ids jsonb NOT NULL,
  target_role_ids jsonb NOT NULL,
  context_role_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  other_role_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('queued','running','completed','completed_no_delta','failed','cancelled')),
  policy_version text NOT NULL,
  prompt_version text NOT NULL,
  model_ref text,
  result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profile_build_runs_workspace_idx ON profile_build_runs(workspace_id, created_at DESC);
COMMENT ON TABLE profile_build_runs IS 'Top-level controlled workflow run from conversation source to PersonaDocument version.';
COMMENT ON COLUMN profile_build_runs.status IS 'completed_no_delta does not create a PersonaVersionCommit.';

CREATE TABLE profile_build_steps (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  profile_build_run_id text NOT NULL REFERENCES profile_build_runs(id) ON DELETE CASCADE,
  step_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('queued','running','succeeded','rejected','failed','skipped')),
  input_ref jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_summary jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profile_build_steps_run_idx ON profile_build_steps(profile_build_run_id, created_at);
COMMENT ON TABLE profile_build_steps IS 'Append-only Profile Build workflow step trace for Trace Console.';

CREATE TABLE provider_traces (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  profile_build_run_id text REFERENCES profile_build_runs(id) ON DELETE SET NULL,
  provider_surface_id text NOT NULL,
  prompt_template_id text NOT NULL,
  json_schema_id text NOT NULL,
  policy_version text NOT NULL,
  model_ref text,
  request_hash text NOT NULL,
  redacted_request jsonb NOT NULL DEFAULT '{}'::jsonb,
  redacted_response jsonb,
  parse_status text NOT NULL CHECK (parse_status IN ('created','parsed','rejected','failed')),
  rejection_reason text,
  token_usage jsonb,
  latency_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX provider_traces_workspace_idx ON provider_traces(workspace_id, created_at DESC);
CREATE INDEX provider_traces_run_idx ON provider_traces(profile_build_run_id);
COMMENT ON TABLE provider_traces IS 'Provider/model call trace. Parsed candidate data remains candidate until backend verification/merge.';
```

### 4.4 Internal evidence/observation tables

These tables are internal P0 support/trace tables. If source retention is `discard_after_successful_merge`, rows that depend on raw quote expansion may be purged or redacted after PersonaDocument version finalization.

```sql
CREATE TABLE evidence_refs (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  canonical_message_id text REFERENCES canonical_conversation_messages(id) ON DELETE SET NULL,
  source_message_id text NOT NULL,
  speaker_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  quote text NOT NULL,
  source_span jsonb NOT NULL DEFAULT '{}'::jsonb,
  quote_match_status text NOT NULL CHECK (quote_match_status IN ('exact','normalized','failed')),
  dedupe_key text NOT NULL,
  timestamp timestamptz,
  retention_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX evidence_refs_workspace_idx ON evidence_refs(workspace_id, source_document_id);
CREATE INDEX evidence_refs_dedupe_idx ON evidence_refs(workspace_id, dedupe_key);
COMMENT ON TABLE evidence_refs IS 'Internal verified quote reference. Not required as long-term product truth when source is discarded.';

CREATE TABLE observation_records (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  profile_build_run_id text REFERENCES profile_build_runs(id) ON DELETE SET NULL,
  target_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  section text NOT NULL,
  claim text NOT NULL,
  evidence_ref_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  validation_status text NOT NULL CHECK (validation_status IN ('validated','rejected')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX observation_records_workspace_role_idx ON observation_records(workspace_id, target_role_id, section);
COMMENT ON TABLE observation_records IS 'Internal validated/rejected observations used by merge and trace. Provider never writes this table directly.';

CREATE TABLE person_evidence_index (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  role_id text REFERENCES workspace_roles(id) ON DELETE CASCADE,
  evidence_ref_id text REFERENCES evidence_refs(id) ON DELETE CASCADE,
  observation_record_id text REFERENCES observation_records(id) ON DELETE CASCADE,
  evidence_role text NOT NULL CHECK (evidence_role IN ('support','counter','speaker','participant','mentioned','third_party_report')),
  section text,
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX person_evidence_index_role_idx ON person_evidence_index(workspace_id, role_id, section);
COMMENT ON TABLE person_evidence_index IS 'Internal query index linking roles to verified evidence/observations. Rebuildable and not model-authored.';
```

### 4.5 Persona versions, documents, and heads

```sql
CREATE TABLE persona_version_commits (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  commit_number integer NOT NULL,
  parent_commit_id text REFERENCES persona_version_commits(id) ON DELETE SET NULL,
  trigger text NOT NULL CHECK (trigger = 'conversation_profile_merge'),
  source_manifest_hash text NOT NULL,
  profile_document_hash text NOT NULL,
  source_manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  profile_change_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, target_role_id, commit_number),
  UNIQUE (workspace_id, target_role_id, profile_document_hash)
);
CREATE INDEX persona_commits_workspace_role_idx ON persona_version_commits(workspace_id, target_role_id, commit_number DESC);
COMMENT ON TABLE persona_version_commits IS 'Immutable version metadata for one target role. Only conversation_profile_merge creates a commit.';

CREATE TABLE persona_documents (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  persona_commit_id text NOT NULL REFERENCES persona_version_commits(id) ON DELETE CASCADE,
  document_version text NOT NULL,
  role_profile jsonb NOT NULL,
  dialogue_style_profile jsonb NOT NULL,
  decision_action_profile jsonb NOT NULL,
  relationship_memories jsonb NOT NULL DEFAULT '[]'::jsonb,
  topic_memories jsonb NOT NULL DEFAULT '[]'::jsonb,
  document_hash text NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, target_role_id, persona_commit_id)
);
CREATE INDEX persona_documents_workspace_role_idx ON persona_documents(workspace_id, target_role_id, generated_at DESC);
COMMENT ON TABLE persona_documents IS 'Commit-pinned five-domain profile snapshot content for one target role. This is the product snapshot.';
COMMENT ON COLUMN persona_documents.relationship_memories IS 'Directed target-owned memories about target/context counterparts; other roles excluded.';

CREATE TABLE persona_heads (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  active_commit_id text REFERENCES persona_version_commits(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, target_role_id)
);
COMMENT ON TABLE persona_heads IS 'Mutable active PersonaDocument pointer per target role. Moves only through profile merge finalize or restore service.';

CREATE TABLE persona_head_move_audits (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  from_commit_id text REFERENCES persona_version_commits(id) ON DELETE SET NULL,
  to_commit_id text NOT NULL REFERENCES persona_version_commits(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('restore','profile_merge_finalize','admin_repair')),
  requested_by text NOT NULL CHECK (requested_by IN ('user','system','admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX persona_head_audit_role_idx ON persona_head_move_audits(workspace_id, target_role_id, created_at DESC);
COMMENT ON TABLE persona_head_move_audits IS 'Append-only audit for active head movement. Restore does not create a new persona commit.';
```

### 4.6 Profile blocks for tools

```sql
CREATE TABLE persona_profile_blocks (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  persona_commit_id text NOT NULL REFERENCES persona_version_commits(id) ON DELETE CASCADE,
  section text NOT NULL CHECK (section IN ('role_profile','dialogue_style','decision_action','relationship_memory','topic_memory')),
  counterpart_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  topic_key text,
  content text NOT NULL,
  content_hash text NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX persona_profile_blocks_lookup_idx ON persona_profile_blocks(workspace_id, target_role_id, persona_commit_id, section);
CREATE UNIQUE INDEX persona_profile_blocks_unique_idx
  ON persona_profile_blocks(
    workspace_id,
    target_role_id,
    persona_commit_id,
    section,
    COALESCE(counterpart_role_id, ''),
    COALESCE(topic_key, '')
  );
COMMENT ON TABLE persona_profile_blocks IS 'String-form profile blocks returned by Persona Chat read tools. Rebuildable from PersonaDocument.';
```

### 4.7 Persona agents and chat

```sql
CREATE TABLE persona_agents (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('active','archived','disabled')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, target_role_id)
);
COMMENT ON TABLE persona_agents IS 'Chat-contact product object for a target role. Does not claim to be the real person.';

CREATE TABLE persona_chat_sessions (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  persona_agent_id text NOT NULL REFERENCES persona_agents(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  default_commit_id text REFERENCES persona_version_commits(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('active','archived','imported','deleted')),
  title text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_sessions_workspace_idx ON persona_chat_sessions(workspace_id, updated_at DESC);
COMMENT ON TABLE persona_chat_sessions IS 'User-Persona Agent chat thread.';

CREATE TABLE persona_chat_messages (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES persona_chat_sessions(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user','persona_agent','assistant_system')),
  text text NOT NULL,
  reply_status text CHECK (reply_status IN ('answered','needs_clarification','insufficient_profile')),
  trace_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_session_idx ON persona_chat_messages(session_id, created_at);
COMMENT ON TABLE persona_chat_messages IS 'Immutable chat messages. reply_status is tool-owned for persona_agent messages.';

CREATE TABLE persona_chat_tool_calls (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES persona_chat_sessions(id) ON DELETE CASCADE,
  user_message_id text REFERENCES persona_chat_messages(id) ON DELETE SET NULL,
  tool_name text NOT NULL,
  tool_kind text NOT NULL CHECK (tool_kind IN ('profile_read','reply_status','workflow_control','trace')),
  input_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('started','succeeded','rejected','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_tool_calls_session_idx ON persona_chat_tool_calls(session_id, created_at);
COMMENT ON TABLE persona_chat_tool_calls IS 'DeepAgent/Persona Chat tool call trace. Includes mandatory assess_persona_reply_status calls.';

CREATE TABLE persona_chat_traces (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES persona_chat_sessions(id) ON DELETE CASCADE,
  user_message_id text NOT NULL REFERENCES persona_chat_messages(id) ON DELETE CASCADE,
  target_role_ids jsonb NOT NULL,
  used_persona_commit_ids jsonb NOT NULL,
  used_profile_block_ids jsonb NOT NULL,
  tool_call_trace_ids jsonb NOT NULL,
  reply_status text NOT NULL CHECK (reply_status IN ('answered','needs_clarification','insufficient_profile')),
  model_ref text,
  prompt_version text NOT NULL,
  policy_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_traces_session_idx ON persona_chat_traces(session_id, created_at DESC);
COMMENT ON TABLE persona_chat_traces IS 'Saved Persona Chat trace. Reply status must equal the reply-status tool result.';
```

### 4.8 Workflow tools, trace issues, queue, workers

```sql
CREATE TABLE workflow_tool_calls (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  profile_build_run_id text REFERENCES profile_build_runs(id) ON DELETE CASCADE,
  tool_name text NOT NULL,
  tool_kind text NOT NULL CHECK (tool_kind IN ('normalize','speaker_binding','role_classification','extract','merge','version_save','head_update','trace')),
  input_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  output_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('queued','running','succeeded','rejected','failed','skipped')),
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, idempotency_key)
);
CREATE INDEX workflow_tool_calls_run_idx ON workflow_tool_calls(profile_build_run_id, created_at);
COMMENT ON TABLE workflow_tool_calls IS 'Controlled workflow toolcall trace for profile build. Write tools are idempotent and not callable by ordinary chat agent.';

CREATE TABLE trace_issues (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  trace_scope text NOT NULL CHECK (trace_scope IN ('import','binding','profile_build','merge','version','chat','queue','worker')),
  scope_id text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('info','warning','error')),
  issue_code text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trace_issues_workspace_idx ON trace_issues(workspace_id, created_at DESC);
COMMENT ON TABLE trace_issues IS 'Trace Console issue list. Replaces EvidenceGap as long-term profile field.';

CREATE TABLE queue_outbox (
  id text PRIMARY KEY,
  workspace_id text REFERENCES workspaces(id) ON DELETE CASCADE,
  queue_name text NOT NULL,
  job_name text NOT NULL,
  job_id text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','publishing','sent','failed_retryable','failed_final')),
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_error_redacted text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX queue_outbox_status_idx ON queue_outbox(status, next_attempt_at);
CREATE INDEX queue_outbox_workspace_idx ON queue_outbox(workspace_id);
COMMENT ON TABLE queue_outbox IS 'Durable handoff from Postgres to Redis/BullMQ. Redis publication is replayable runtime state.';

CREATE TABLE worker_runs (
  id text PRIMARY KEY,
  workspace_id text REFERENCES workspaces(id) ON DELETE CASCADE,
  queue_name text NOT NULL,
  job_id text NOT NULL,
  worker_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('started','succeeded','retryable_failed','final_failed','cancelled')),
  attempt_number integer NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  redacted_error text,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (job_id, attempt_number)
);
CREATE INDEX worker_runs_workspace_idx ON worker_runs(workspace_id, started_at DESC);
COMMENT ON TABLE worker_runs IS 'Worker execution attempt log for runtime observability. Product truth remains in domain tables.';
```

### 4.9 Future proactive messaging tables

```sql
CREATE TABLE proactive_message_proposals (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  persona_agent_id text NOT NULL REFERENCES persona_agents(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  trigger_kind text NOT NULL,
  proposal_text text NOT NULL,
  rationale_summary text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','approved','rejected','expired')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE proactive_message_proposals IS 'P1/P2 proactive message candidates. Not automatic sending in P0.';

CREATE TABLE proactive_message_outbox (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  proposal_id text NOT NULL REFERENCES proactive_message_proposals(id) ON DELETE CASCADE,
  delivery_status text NOT NULL CHECK (delivery_status IN ('pending','sent','failed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE proactive_message_outbox IS 'P1/P2 delivery outbox for approved proactive messages. Redis may deliver, but Postgres owns status.';
```

## 5. Transaction boundaries

| Transaction | Tables | Rule |
|---|---|---|
| Source import | `source_documents`, `source_speakers`, `canonical_conversation_messages`, `import_quality_reports`, `queue_outbox` | Commit source metadata and outbox intent atomically. |
| Speaker binding | `speaker_role_bindings`, `workspace_roles` if create_new | Role create + binding confirmation atomic. |
| Profile build finalize | `persona_version_commits`, `persona_documents`, `persona_profile_blocks`, `persona_heads`, `persona_head_move_audits`, `source_documents` status | If any write fails, head does not move. |
| Restore | `persona_heads`, `persona_head_move_audits` | No new commit; verify target commit/document exists. |
| Persona Chat response | `persona_chat_tool_calls`, `persona_chat_traces`, `persona_chat_messages` | Saved reply status must match status toolcall. |
| Agent chat import | `source_documents`, canonical messages where retained, `queue_outbox` | Imported chat enters same profile build workflow. |

## 6. Repository boundaries

| Repository | Owns | Must not do |
|---|---|---|
| `WorkspaceRepository` | workspaces and purge roots. | Profile merge. |
| `RoleRepository` | workspace roles and speaker bindings. | Generate profile memory. |
| `SourceRepository` | source metadata, speakers, canonical messages, quality reports, retention status. | Move PersonaHead. |
| `ProfileBuildRepository` | runs, steps, provider traces, workflow toolcalls. | Save PersonaDocument outside merge finalization. |
| `PersonaVersionRepository` | commits, documents, heads, head move audit, profile blocks. | Accept provider output directly. |
| `ChatRepository` | agents, sessions, messages, toolcalls, traces. | Update long-term memory directly. |
| `QueueOutboxRepository` | queue_outbox and publication recovery. | Treat Redis state as product truth. |

## 7. Purge behavior

Workspace purge deletes:

- workspace roles and bindings;
- source documents and canonical messages;
- import reports;
- profile build runs/steps/traces;
- evidence/observation/index internal rows;
- persona commits/documents/heads/profile blocks;
- chat agents/sessions/messages/toolcalls/traces;
- queue outbox and worker runs;
- trace issues;
- proactive proposal/outbox rows if present.

Local `.persona/traces/` and `.persona/documents/` artifacts are outside product purge unless a developer tool explicitly deletes them.

## 8. Negative table decisions

| Table | Decision |
|---|---|
| `persona_snapshots` | Not a P0 product table. Optional internal storage block only if implementation needs it; must not appear as API DTO. |
| `answer_evidence_gaps` | Removed from P0. Use trace issues and reply boundary notes. |
| `manual_test_fixtures` | Not a product table. Test fixtures live in tests/CLI/CI. |
| Redis-only job truth | Not allowed. `queue_outbox` is durable handoff. |
