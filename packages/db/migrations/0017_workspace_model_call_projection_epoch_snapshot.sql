-- Existing installations may have applied 0016 before per-epoch snapshot timestamps existed. The
-- initial 0000/0016 schemas also declare this column for fresh databases; IF NOT EXISTS makes this
-- historical migration safe in both paths.
ALTER TABLE workspace_model_call_projection_jobs
  ADD COLUMN IF NOT EXISTS desired_epoch_snapshot_at timestamptz NOT NULL DEFAULT now();

COMMENT ON COLUMN workspace_model_call_projection_jobs.desired_epoch_snapshot_at IS
  'Fixed retention/materialization timestamp for the current desired epoch; retries reuse it byte-for-byte.';
