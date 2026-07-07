-- Transfer (ADR-020): admit the memory_import commit trigger. The backend-design §0 anchor called
-- the trigger a bare text column, but the 0000 bootstrap actually carries a CHECK pinned to
-- 'conversation_profile_merge' — rebuild it (0006 pattern: DROP CONSTRAINT IF EXISTS + ADD) to the
-- two-value contract enum. The evergreen 0000 bootstrap carries the same two-value shape for fresh
-- test schemas.

ALTER TABLE persona_version_commits
  DROP CONSTRAINT IF EXISTS persona_version_commits_trigger_check;
ALTER TABLE persona_version_commits
  ADD CONSTRAINT persona_version_commits_trigger_check
  CHECK (trigger IN ('conversation_profile_merge', 'memory_import'));
