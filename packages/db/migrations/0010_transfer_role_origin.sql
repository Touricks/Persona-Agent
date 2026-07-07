-- Transfer provenance columns (ADR-020 Q4): sticky earliest-known origin identity for roles that
-- landed via Transfer import. Locally created roles keep NULL (never backfilled) — "was imported"
-- is read directly from NULL-ness; export falls back to the current {workspaceId, roleId}.
-- Pure additive ALTERs — no wipe; the evergreen 0000 bootstrap carries the same shape for fresh
-- test schemas (repo convention, see 0006/0009).

ALTER TABLE workspace_roles
  ADD COLUMN IF NOT EXISTS origin_workspace_id text,
  ADD COLUMN IF NOT EXISTS origin_role_id text;

CREATE INDEX IF NOT EXISTS workspace_roles_origin_idx
  ON workspace_roles(workspace_id, origin_workspace_id, origin_role_id)
  WHERE origin_workspace_id IS NOT NULL;

COMMENT ON COLUMN workspace_roles.origin_workspace_id IS
  'Transfer provenance (ADR-020): workspace id of the earliest known export origin. NULL = locally created role; upgrade/reuse matching is exact within the target workspace only.';
COMMENT ON COLUMN workspace_roles.origin_role_id IS
  'Transfer provenance (ADR-020): role id at the earliest known export origin. Sticky across re-exports so multi-hop transfers keep a stable person identity.';
