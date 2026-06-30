ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;

UPDATE workspaces
   SET last_activity_at = COALESCE(last_activity_at, updated_at, created_at, now())
 WHERE last_activity_at IS NULL;

ALTER TABLE workspaces ALTER COLUMN last_activity_at SET DEFAULT now();
ALTER TABLE workspaces ALTER COLUMN last_activity_at SET NOT NULL;

CREATE INDEX IF NOT EXISTS workspaces_last_activity_idx ON workspaces(last_activity_at DESC, created_at DESC);
