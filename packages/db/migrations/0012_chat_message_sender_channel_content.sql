-- 084: unify chat message sender vocabulary (D1), add channel visibility (D2), evolve content to a
-- typed union carrier (D5), and add deterministic in-transaction ordering (turn_index).
-- Pattern follows 0011: rebuild CHECKs here, mirror the same final shape into the evergreen 0000
-- bootstrap for fresh test schemas.

ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_sender_check;

-- D4: one-shot value rewrite. assistant_system has no producers; the UPDATE is defensive.
UPDATE persona_chat_messages SET sender = 'assistant' WHERE sender = 'persona_agent';
UPDATE persona_chat_messages SET sender = 'system' WHERE sender = 'assistant_system';

ALTER TABLE persona_chat_messages ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'chat';
-- Ex-assistant_system rows carried trace-only semantics; absorb them into channel=trace.
UPDATE persona_chat_messages SET channel = 'trace' WHERE sender = 'system';

ALTER TABLE persona_chat_messages ADD COLUMN IF NOT EXISTS content_kind text NOT NULL DEFAULT 'text';
ALTER TABLE persona_chat_messages ADD COLUMN IF NOT EXISTS payload jsonb;
ALTER TABLE persona_chat_messages ADD COLUMN IF NOT EXISTS turn_index integer NOT NULL DEFAULT 0;
ALTER TABLE persona_chat_messages ALTER COLUMN text DROP NOT NULL;

ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_sender_check
  CHECK (sender IN ('user','assistant','system','tool'));
ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_channel_check;
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_channel_check
  CHECK (channel IN ('chat','trace'));
ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_content_kind_check;
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_content_kind_check
  CHECK (content_kind IN ('text','tool_use','tool_result'));
-- Shape invariants mirroring the contract union:
ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_content_shape_check;
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_content_shape_check
  CHECK (
    (content_kind = 'text' AND text IS NOT NULL AND payload IS NULL)
    OR (content_kind = 'tool_use' AND payload IS NOT NULL)
    OR (content_kind = 'tool_result' AND payload IS NOT NULL AND text IS NULL)
  );
ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_tool_trace_check;
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_tool_trace_check
  CHECK (sender <> 'tool' OR channel = 'trace');
ALTER TABLE persona_chat_messages DROP CONSTRAINT IF EXISTS persona_chat_messages_reply_status_scope_check;
ALTER TABLE persona_chat_messages
  ADD CONSTRAINT persona_chat_messages_reply_status_scope_check
  CHECK (reply_status IS NULL OR (sender = 'assistant' AND channel = 'chat'));

CREATE INDEX IF NOT EXISTS chat_messages_session_channel_idx
  ON persona_chat_messages(session_id, channel, created_at, turn_index);
