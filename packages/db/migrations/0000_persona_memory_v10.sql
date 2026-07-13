CREATE TABLE users (
  id text PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_idx ON users(email);
COMMENT ON TABLE users IS 'PersonaMemory account credentials; owns workspaces.owner_id.';

CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions(user_id);
COMMENT ON TABLE sessions IS 'Server-side session rows keyed by the SHA-256 hash of the raw session token cookie.';

CREATE TABLE workspaces (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  owner_id text REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workspaces_last_activity_idx ON workspaces(last_activity_at DESC, created_at DESC);
CREATE INDEX workspaces_owner_idx ON workspaces(owner_id);
COMMENT ON TABLE workspaces IS 'Tenant/workspace boundary for all PersonaMemory product state.';

INSERT INTO users (id, email, password_hash)
VALUES ('user_service_eval', 'service-eval@persona-memory.local', 'SERVICE_ACCOUNT_NO_PASSWORD_LOGIN');
COMMENT ON COLUMN workspaces.owner_id IS 'Owning user id; seeded service account user_service_eval backstops legacy/eval-created workspaces.';

CREATE TABLE workspace_roles (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  note text NOT NULL DEFAULT '',
  aliases jsonb NOT NULL DEFAULT '[]'::jsonb,
  profile_class text NOT NULL CHECK (profile_class IN ('target','context','other')),
  identity_kind text NOT NULL DEFAULT 'imported' CHECK (identity_kind IN ('user_self','imported')),
  role_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  origin_workspace_id text,
  origin_role_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, display_name)
);
CREATE INDEX workspace_roles_workspace_idx ON workspace_roles(workspace_id);
CREATE UNIQUE INDEX workspace_roles_user_self_unique_idx ON workspace_roles(workspace_id) WHERE identity_kind = 'user_self';
CREATE INDEX workspace_roles_class_idx ON workspace_roles(workspace_id, profile_class);
CREATE INDEX workspace_roles_origin_idx ON workspace_roles(workspace_id, origin_workspace_id, origin_role_id) WHERE origin_workspace_id IS NOT NULL;
COMMENT ON TABLE workspace_roles IS 'Workspace-level role registry. profile_class is profile participation policy, not identity fact.';
COMMENT ON COLUMN workspace_roles.profile_class IS 'target owns PersonaDocument/Agent; context can appear in target RelationshipMemory; other excluded.';
COMMENT ON COLUMN workspace_roles.note IS 'User-owned role note shown in Role Registry; not a profile fact.';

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
  action text NOT NULL CHECK (action IN ('bind_existing','create_new','unknown','ignore','bind_existing_target','create_new_target','bind_existing_context','create_new_context','other')),
  status text NOT NULL CHECK (status IN ('suggested','confirmed','rejected')),
  confirmed_by_user boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id, source_speaker_id, status)
);
CREATE INDEX speaker_bindings_workspace_source_idx ON speaker_role_bindings(workspace_id, source_document_id);
CREATE INDEX speaker_bindings_role_idx ON speaker_role_bindings(workspace_id, workspace_role_id);
COMMENT ON TABLE speaker_role_bindings IS 'Per-source speaker binding decision. Legacy action values are retained for migration safety, but public APIs accept only target/context/other decisions.';

CREATE TABLE source_speaker_binding_drafts (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  source_speaker_id text NOT NULL REFERENCES source_speakers(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('bind_existing_target','create_new_target','bind_existing_context','create_new_context','bind_draft_person','other')),
  workspace_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  display_name text,
  note text NOT NULL DEFAULT '',
  origin_source_speaker_id text REFERENCES source_speakers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_speaker_id)
);
CREATE INDEX speaker_binding_drafts_source_idx ON source_speaker_binding_drafts(workspace_id, source_document_id);
COMMENT ON TABLE source_speaker_binding_drafts IS 'Per-speaker saved binding draft. Drafts survive refresh but never create roles or effective bindings until the source-level commit; commit consumes and deletes them.';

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
  origin text NOT NULL DEFAULT 'human' CHECK (origin IN ('human','synthetic')),
  retention_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_document_id, source_message_id)
);
CREATE INDEX canonical_messages_workspace_source_idx ON canonical_conversation_messages(workspace_id, source_document_id, order_index);
COMMENT ON TABLE canonical_conversation_messages IS 'Normalized conversation messages used for profile build. May be discarded after merge by retention policy.';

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
  status text NOT NULL CHECK (status IN ('queued','running','completed','completed_no_delta','completed_partial','failed','cancelled')),
  policy_version text NOT NULL,
  prompt_version text NOT NULL,
  model_ref text,
  result_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Task 086 running lease (operator/runtime state, never mapped into a run DTO): the worker renewal timer
  -- stamps lease_expires_at/lease_owner on the running run and the API sweeper reclaims an expired lease.
  lease_expires_at timestamptz,
  lease_owner text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profile_build_runs_workspace_idx ON profile_build_runs(workspace_id, created_at DESC);
-- Workspace single-flight backstop (migration 0013): at most one queued/running run per workspace.
CREATE UNIQUE INDEX profile_build_runs_workspace_single_flight_idx ON profile_build_runs(workspace_id) WHERE status IN ('queued','running');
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

CREATE TABLE persona_version_commits (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  target_role_id text NOT NULL REFERENCES workspace_roles(id) ON DELETE CASCADE,
  commit_number integer NOT NULL,
  parent_commit_id text REFERENCES persona_version_commits(id) ON DELETE SET NULL,
  trigger text NOT NULL CHECK (trigger IN ('conversation_profile_merge', 'memory_import')),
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
  ON persona_profile_blocks(workspace_id, target_role_id, persona_commit_id, section, COALESCE(counterpart_role_id, ''), COALESCE(topic_key, ''));
COMMENT ON TABLE persona_profile_blocks IS 'String-form profile blocks returned by Persona Chat read tools. Rebuildable from PersonaDocument.';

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
  summary text,
  interlocutor_mode text NOT NULL DEFAULT 'self' CHECK (interlocutor_mode IN ('self','roleplay')),
  counterpart_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_sessions_workspace_idx ON persona_chat_sessions(workspace_id, updated_at DESC);
COMMENT ON TABLE persona_chat_sessions IS 'User-Persona Agent chat thread.';

-- 084: sender vocabulary user/assistant/system/tool (D1); channel carries visibility (D2);
-- content_kind + payload carry the typed content union (D5); turn_index gives deterministic
-- in-transaction ordering (mirrors migration 0012 final shape for fresh test schemas).
CREATE TABLE persona_chat_messages (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES persona_chat_sessions(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user','assistant','system','tool')),
  channel text NOT NULL DEFAULT 'chat' CHECK (channel IN ('chat','trace')),
  content_kind text NOT NULL DEFAULT 'text' CHECK (content_kind IN ('text','tool_use','tool_result')),
  text text,
  payload jsonb,
  turn_index integer NOT NULL DEFAULT 0,
  reply_status text CHECK (reply_status IN ('answered','needs_clarification','insufficient_profile')),
  trace_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT persona_chat_messages_content_shape_check CHECK (
    (content_kind = 'text' AND text IS NOT NULL AND payload IS NULL)
    OR (content_kind = 'tool_use' AND payload IS NOT NULL)
    OR (content_kind = 'tool_result' AND payload IS NOT NULL AND text IS NULL)
  ),
  CONSTRAINT persona_chat_messages_tool_trace_check CHECK (sender <> 'tool' OR channel = 'trace'),
  CONSTRAINT persona_chat_messages_reply_status_scope_check CHECK (
    reply_status IS NULL OR (sender = 'assistant' AND channel = 'chat')
  )
);
CREATE INDEX chat_messages_session_idx ON persona_chat_messages(session_id, created_at);
CREATE INDEX chat_messages_session_channel_idx ON persona_chat_messages(session_id, channel, created_at, turn_index);
COMMENT ON TABLE persona_chat_messages IS 'Immutable chat messages. reply_status is tool-owned for assistant chat replies; channel=trace carries retrieval-loop intermediate turns.';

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
  strategy text CHECK (strategy IN ('fixed','langchain')),
  fallback_reason text,
  rounds integer CHECK (rounds IS NULL OR rounds >= 0),
  stop_reason text CHECK (stop_reason IN ('completed','max_rounds','fallback','already_completed')),
  model_ref text,
  prompt_version text NOT NULL,
  policy_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_traces_session_idx ON persona_chat_traces(session_id, created_at DESC);
COMMENT ON TABLE persona_chat_traces IS 'Saved Persona Chat trace. Reply status must equal the reply-status tool result.';

-- 087-A provider model-call observability (mirrored from migration 0015): one reference row per Persona
-- Chat provider call; the large request/response blob lives in the ArtifactStore. Debug-only surface
-- gated by PERSONA_PROVIDER_TRACE. Not product truth; the persona_chat_traces/tool_calls tables are untouched.
CREATE TABLE persona_chat_model_call_refs (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES persona_chat_sessions(id) ON DELETE CASCADE,
  user_message_id text NOT NULL REFERENCES persona_chat_messages(id) ON DELETE CASCADE,
  call_seq integer NOT NULL,
  call_kind text NOT NULL CHECK (call_kind IN ('retrieval_loop','final_reply')),
  model_ref text NOT NULL,
  status text NOT NULL CHECK (status IN ('succeeded','failed')),
  http_status integer,
  latency_ms integer NOT NULL,
  token_usage jsonb,
  prompt_template_id text,
  policy_version text,
  reasoning_effort text,
  thinking_type text,
  artifact_uri text,
  payload_sha256 text,
  payload_bytes integer,
  truncated boolean NOT NULL DEFAULT false,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX persona_chat_model_call_refs_scope_idx
  ON persona_chat_model_call_refs(workspace_id, session_id, user_message_id, call_seq);
COMMENT ON TABLE persona_chat_model_call_refs IS 'Debug-only Persona Chat provider call references (087-A): one row per provider call, large blob in ArtifactStore. Gated by PERSONA_PROVIDER_TRACE. Not product truth.';

-- ADR-022 workspace-wide model-call observability (mirrored from migration 0016). These are a clean
-- cutover truth and do not reuse either legacy provider_traces or persona_chat_model_call_refs.
CREATE TABLE workspace_model_call_events (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  origin jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempt integer NOT NULL CHECK (attempt > 0),
  provider text NOT NULL,
  model_ref text NOT NULL,
  endpoint_path text NOT NULL,
  provider_surface_id text NOT NULL,
  prompt_template_id text NOT NULL,
  prompt_version text NOT NULL,
  content_hash text NOT NULL,
  experiment_arm text NOT NULL,
  prompt_contract_id text NOT NULL,
  supply_layout_id text NOT NULL,
  response_schema_id text NOT NULL,
  policy_version text NOT NULL,
  started_at timestamptz NOT NULL,
  completed_at timestamptz NOT NULL,
  duration_ms integer NOT NULL CHECK (duration_ms >= 0),
  status text NOT NULL CHECK (status IN ('succeeded','failed')),
  http_status integer,
  provider_status text,
  provider_response_id text,
  token_usage jsonb,
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  capture_state text NOT NULL CHECK (capture_state IN ('payload_pending','payload_ready','payload_missing','payload_expired','capture_size_limit_exceeded')),
  capture_failure jsonb,
  capture_sha256 text NOT NULL,
  error jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workspace_model_call_events_timeline_idx ON workspace_model_call_events(workspace_id, started_at DESC, id DESC);
CREATE INDEX workspace_model_call_events_detail_idx ON workspace_model_call_events(workspace_id, id);
CREATE INDEX workspace_model_call_events_retention_idx ON workspace_model_call_events(workspace_id, started_at);
COMMENT ON TABLE workspace_model_call_events IS 'ADR-022 workspace-wide provider attempt metadata write truth. Clean-cutover replacement; never sourced from legacy Trace tables.';

CREATE TABLE workspace_model_call_capture_outbox (
  model_call_id text PRIMARY KEY REFERENCES workspace_model_call_events(id) ON DELETE CASCADE,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  logical_record jsonb NOT NULL,
  logical_record_sha256 text NOT NULL,
  logical_record_bytes integer NOT NULL CHECK (logical_record_bytes > 0 AND logical_record_bytes <= 2097152),
  recovery_copy_state text NOT NULL DEFAULT 'pending' CHECK (recovery_copy_state IN ('pending','writing','ready','missing','collision','expired')),
  recovery_copy_sha256 text,
  recovery_copy_key text,
  attempt_count integer NOT NULL DEFAULT 0,
  lease_owner text,
  lease_expires_at timestamptz,
  next_attempt_at timestamptz,
  last_error_redacted text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workspace_model_call_capture_outbox_claim_idx ON workspace_model_call_capture_outbox(recovery_copy_state, next_attempt_at, created_at);
CREATE INDEX workspace_model_call_capture_outbox_workspace_idx ON workspace_model_call_capture_outbox(workspace_id, created_at);
COMMENT ON TABLE workspace_model_call_capture_outbox IS 'ADR-022 complete server-redacted logical records and recovery-copy retry state. DB body is projector truth.';

CREATE TABLE workspace_model_call_projection_jobs (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  desired_epoch integer NOT NULL DEFAULT 0,
  desired_epoch_snapshot_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','projecting','retryable','failed')),
  attempt_count integer NOT NULL DEFAULT 0,
  lease_owner text,
  lease_expires_at timestamptz,
  next_attempt_at timestamptz,
  last_error_code text,
  last_error_redacted text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE workspace_model_call_projection_jobs IS 'Coalesced ADR-022 canonical snapshot projection intent. desired_epoch and its immutable retention/materialization timestamp advance atomically with capture.';

CREATE TABLE workspace_model_call_projection_states (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  projected_epoch integer NOT NULL DEFAULT 0,
  generation integer NOT NULL DEFAULT 0,
  canonical_sha256 text,
  canonical_bytes integer,
  availability_state text NOT NULL DEFAULT 'pending',
  availability_detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_projected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE workspace_model_call_projection_states IS 'Last fully published ADR-022 canonical events.json state and typed availability.';

CREATE TABLE workspace_model_call_retention_accumulators (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  expired_count integer NOT NULL DEFAULT 0,
  oldest_expired_started_at timestamptz,
  newest_expired_started_at timestamptz,
  reason text NOT NULL DEFAULT 'retention_expired',
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE workspace_model_call_retention_accumulators IS 'Body-free aggregate evidence of expired ADR-022 complete records; no ids or sensitive content retained.';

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

-- Task 086 worker liveness (mirrored from migration 0014): DB-only heartbeat rows upserted per worker
-- instance after a successful Redis ping; the API POST /profile-builds health gate reads freshness.
CREATE TABLE worker_heartbeats (
  id text PRIMARY KEY,
  worker_name text NOT NULL,
  queues jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE worker_heartbeats IS 'DB-only worker liveness signal (task 086): worker upserts one row per instance after a successful Redis ping; the API POST health gate reads freshness. Not product truth.';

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
