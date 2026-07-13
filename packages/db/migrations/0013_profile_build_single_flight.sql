-- Profile Build workspace single-flight: at most one queued/running profile_build_run per workspace.
-- The partial unique index below is the concurrency backstop that closes the insert-insert race in
-- ProfileBuildRepository.startProfileBuild (the transaction-local SELECT pre-check gives the friendly
-- error; the index converts a lost race into a 23505 mapped to the same PROFILE_BUILD_RUN_ALREADY_IN_FLIGHT
-- code). CREATE UNIQUE INDEX fails if two in-flight rows already share a workspace, so the cleanup runs
-- first: it force-resolves every currently in-flight run (and its in-flight steps and pending outbox rows)
-- to a terminal state so the index can be built. The cleanup uses one CTE chain so all three tables act on
-- the SAME set of run ids captured before the runs UPDATE flips their status out of ('queued','running').
-- Per 0006/0011 bootstrap-sync convention the same partial unique index is mirrored into the evergreen
-- 0000 bootstrap (no cleanup segment there: fresh test schemas carry no residual in-flight rows).

WITH cancelled_runs AS (
  UPDATE profile_build_runs
     SET status = 'cancelled',
         result_summary = result_summary || '{"cancelledReason":"single_flight_migration"}'::jsonb,
         updated_at = now()
   WHERE status IN ('queued','running')
  RETURNING id
),
skipped_steps AS (
  UPDATE profile_build_steps
     SET status = 'skipped',
         finished_at = now()
   WHERE profile_build_run_id IN (SELECT id FROM cancelled_runs)
     AND status IN ('queued','running')
  RETURNING id
)
UPDATE queue_outbox
   SET status = 'failed_final',
       last_error_redacted = 'cancelled by 0013 profile build single-flight migration',
       updated_at = now()
 WHERE queue_name = 'profile-build'
   AND status IN ('pending','publishing','failed_retryable')
   AND payload->>'profileBuildRunId' IN (SELECT id FROM cancelled_runs);

CREATE UNIQUE INDEX IF NOT EXISTS profile_build_runs_workspace_single_flight_idx
  ON profile_build_runs(workspace_id)
  WHERE status IN ('queued','running');
