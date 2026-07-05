-- Adds the B3 `completed_partial` run status to the profile_build_runs status CHECK constraint so a
-- run whose role_profile succeeded but has one or more failed non-core sections can be persisted and
-- stay user-visible (Architecture 05 §3 terminal-state decision table). The rest of the enum is kept
-- unchanged; the evergreen 0000 bootstrap already carries this same shape for fresh test schemas.
ALTER TABLE profile_build_runs DROP CONSTRAINT IF EXISTS profile_build_runs_status_check;

ALTER TABLE profile_build_runs
  ADD CONSTRAINT profile_build_runs_status_check
  CHECK (status IN ('queued','running','completed','completed_no_delta','completed_partial','failed','cancelled'));

COMMENT ON COLUMN profile_build_runs.status IS 'completed_no_delta does not create a PersonaVersionCommit; completed_partial marks role_profile success with >=1 failed non-core section (retention skipped).';
