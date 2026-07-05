CREATE TABLE IF NOT EXISTS source_speaker_binding_drafts (
  id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source_document_id text NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  source_speaker_id text NOT NULL REFERENCES source_speakers(id) ON DELETE CASCADE,
  decision text NOT NULL CHECK (decision IN ('bind_existing_target','create_new_target','bind_existing_context','create_new_context','bind_draft_person','other')),
  workspace_role_id text REFERENCES workspace_roles(id) ON DELETE SET NULL,
  display_name text,
  note text NOT NULL DEFAULT '',
  origin_source_speaker_id text REFERENCES source_speakers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_speaker_id)
);
CREATE INDEX IF NOT EXISTS speaker_binding_drafts_source_idx ON source_speaker_binding_drafts(workspace_id, source_document_id);
COMMENT ON TABLE source_speaker_binding_drafts IS 'Per-speaker saved binding draft. Drafts survive refresh but never create roles or effective bindings until the source-level commit; commit consumes and deletes them.';
