ALTER TABLE workspace_roles ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';

ALTER TABLE speaker_role_bindings DROP CONSTRAINT IF EXISTS speaker_role_bindings_action_check;

ALTER TABLE speaker_role_bindings
  ADD CONSTRAINT speaker_role_bindings_action_check
  CHECK (
    action IN (
      'bind_existing',
      'create_new',
      'unknown',
      'ignore',
      'bind_existing_target',
      'create_new_target',
      'bind_existing_context',
      'create_new_context',
      'other'
    )
  );

COMMENT ON COLUMN workspace_roles.note IS 'User-owned role note shown in Role Registry; not a profile fact.';
COMMENT ON TABLE speaker_role_bindings IS 'Per-source speaker binding decision. Legacy action values are retained for migration safety, but public APIs accept only target/context/other decisions.';
