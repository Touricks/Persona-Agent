-- ADR-022 durable workspace model-call observability. These tables intentionally start a clean cutover;
-- they do not read, transform, or backfill persona_chat_model_call_refs / provider_traces.
CREATE TABLE IF NOT EXISTS workspace_model_call_events (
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
CREATE INDEX IF NOT EXISTS workspace_model_call_events_timeline_idx
  ON workspace_model_call_events(workspace_id, started_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS workspace_model_call_events_detail_idx
  ON workspace_model_call_events(workspace_id, id);
CREATE INDEX IF NOT EXISTS workspace_model_call_events_retention_idx
  ON workspace_model_call_events(workspace_id, started_at);
COMMENT ON TABLE workspace_model_call_events IS 'ADR-022 workspace-wide provider attempt metadata write truth. Clean-cutover replacement; never sourced from legacy Trace tables.';

CREATE TABLE IF NOT EXISTS workspace_model_call_capture_outbox (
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
CREATE INDEX IF NOT EXISTS workspace_model_call_capture_outbox_claim_idx
  ON workspace_model_call_capture_outbox(recovery_copy_state, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS workspace_model_call_capture_outbox_workspace_idx
  ON workspace_model_call_capture_outbox(workspace_id, created_at);
COMMENT ON TABLE workspace_model_call_capture_outbox IS 'ADR-022 complete server-redacted logical records and recovery-copy retry state. DB body is projector truth.';

CREATE TABLE IF NOT EXISTS workspace_model_call_projection_jobs (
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

CREATE TABLE IF NOT EXISTS workspace_model_call_projection_states (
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

CREATE TABLE IF NOT EXISTS workspace_model_call_retention_accumulators (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  expired_count integer NOT NULL DEFAULT 0,
  oldest_expired_started_at timestamptz,
  newest_expired_started_at timestamptz,
  reason text NOT NULL DEFAULT 'retention_expired',
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE workspace_model_call_retention_accumulators IS 'Body-free aggregate evidence of expired ADR-022 complete records; no ids or sensitive content retained.';
