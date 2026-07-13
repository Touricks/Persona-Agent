-- 087-A provider model-call observability (slice 1). One reference row per Persona Chat provider call
-- (every langchain retrieval loop round plus the final reply). The large request/response blob is stored
-- as a MinIO/local ArtifactStore object (key model-calls/{workspace}/{session}/{userMessage}/{seq}-{kind}.json,
-- redacted); this table holds only "answerable without opening the object" metadata plus the artifact URI.
-- Debug-only surface gated by PERSONA_PROVIDER_TRACE; not product truth, and the existing
-- persona_chat_traces/tool_calls audit tables are untouched. Non-chat provider calls (profile-build) do
-- not land here — the worker hook only writes when the AsyncLocalStorage chat call-context is present.
-- Per the 0006/0011/0013/0014 bootstrap-sync convention the same table is mirrored into the evergreen 0000
-- bootstrap (which fresh test schemas apply on their own), so 0000-only schemas match 0000-through-0015 DBs.

CREATE TABLE IF NOT EXISTS persona_chat_model_call_refs (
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
CREATE INDEX IF NOT EXISTS persona_chat_model_call_refs_scope_idx
  ON persona_chat_model_call_refs(workspace_id, session_id, user_message_id, call_seq);
COMMENT ON TABLE persona_chat_model_call_refs IS 'Debug-only Persona Chat provider call references (087-A): one row per provider call, large blob in ArtifactStore. Gated by PERSONA_PROVIDER_TRACE. Not product truth.';
