CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS owner_id text REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS workspaces_owner_idx ON workspaces(owner_id);

-- Seeds a fixed service account so the eval-harness bearer-token bypass and
-- pre-existing (pre-auth) workspace rows have a stable owner identity.
INSERT INTO users (id, email, password_hash)
VALUES ('user_service_eval', 'service-eval@persona-memory.local', 'SERVICE_ACCOUNT_NO_PASSWORD_LOGIN')
ON CONFLICT (id) DO NOTHING;

UPDATE workspaces
   SET owner_id = 'user_service_eval'
 WHERE owner_id IS NULL;
