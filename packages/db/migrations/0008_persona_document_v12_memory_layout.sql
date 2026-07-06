-- ADR-019 v12 breaking change: topic memories become file-style append layering (topicKey ->
-- currentSummary + entries[]), the decision domain becomes a flat append-only record list with
-- subject labels, and relationship entries gain the evidence-gated perceivedCounterpartView
-- subfield. The strict contract rejects persona-document.v11 rows and pre-launch compatibility
-- shims stay forbidden (0007 precedent), so all persona version state is wiped; personas are
-- rebuilt through Profile Build. Conversation sources, canonical messages, observation/evidence
-- rows, runs, and traces are untouched. Chat sessions keep their rows but any default commit
-- reference is cleared by FK SET NULL when commits are deleted.
BEGIN;

DELETE FROM persona_head_move_audits;
DELETE FROM persona_heads;
DELETE FROM persona_profile_blocks;
DELETE FROM persona_documents;
DELETE FROM persona_version_commits;

-- ADR-019 Addendum A3: topic_key is declared the generic memory key for block rows (topic blocks
-- store the normalized topic key today; the column doubles as the per-record key when the E3 tool
-- surface splits decision/topic blocks by retrieval unit; unique index already COALESCEs it).
COMMENT ON COLUMN persona_profile_blocks.topic_key IS
  'Generic memory key for section-scoped block rows (ADR-019 A3): topic_memory rows carry the normalized topic key; reserved as the per-record key for section block splits.';

COMMIT;
