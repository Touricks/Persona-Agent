-- E5 (chat-execution-plan §3 E5 + ADR-003 Addendum A2/A3): chat session situational summary,
-- user-self identity separation on the role registry, synthetic-origin marking on canonical
-- messages, and the E6 pre-provisioned session identity columns (NO business logic reads the
-- pre-provisioned columns until E6 wires roleplay semantics).
-- Pure additive ALTTERs — no wipe; the evergreen 0000 bootstrap carries the same shape for fresh
-- test schemas (repo convention, see 0006).

ALTER TABLE persona_chat_sessions
  ADD COLUMN IF NOT EXISTS summary text,
  ADD COLUMN IF NOT EXISTS interlocutor_mode text NOT NULL DEFAULT 'self'
    CHECK (interlocutor_mode IN ('self','roleplay')),
  ADD COLUMN IF NOT EXISTS counterpart_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL;

COMMENT ON COLUMN persona_chat_sessions.summary IS
  'Situational session summary (ADR-003 Addendum A3). Generated ONLY on explicit user import/沉淀 actions inside the import transaction; never automatic, never on ordinary chat/archive/timer.';
COMMENT ON COLUMN persona_chat_sessions.interlocutor_mode IS
  'E6 pre-provisioned (self|roleplay). E5 writes only the default; roleplay semantics land in E6.';
COMMENT ON COLUMN persona_chat_sessions.counterpart_role_id IS
  'E6 pre-provisioned: the user-side interlocutor role for this session. E5 leaves it NULL.';

ALTER TABLE workspace_roles
  ADD COLUMN IF NOT EXISTS identity_kind text NOT NULL DEFAULT 'imported'
    CHECK (identity_kind IN ('user_self','imported'));

CREATE UNIQUE INDEX IF NOT EXISTS workspace_roles_user_self_unique_idx
  ON workspace_roles(workspace_id) WHERE identity_kind = 'user_self';

COMMENT ON COLUMN workspace_roles.identity_kind IS
  'Separates the user''s own persona model (user_self, one per workspace) from imported character personas — export filtering and chat-import owner locking depend on this.';

ALTER TABLE canonical_conversation_messages
  ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'human'
    CHECK (origin IN ('human','synthetic'));

COMMENT ON COLUMN canonical_conversation_messages.origin IS
  'Authoritative provenance marker: synthetic = persona-agent generated speech (context only, NEVER evidence for any profile domain, ADR-003 Addendum A2); message_type stays a structural category.';
