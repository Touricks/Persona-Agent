-- B6a breaking change: relationshipMemorySchema v2 (file-style append-only entries[] per
-- counterpart, currentSummary derived). The strict contract rejects persona-document.v10 rows and
-- the roadmap forbids compatibility shims pre-launch (p3 §0.8), so all persona version state is
-- wiped; personas are rebuilt through Profile Build. Conversation sources, canonical messages,
-- observation/evidence rows, runs, and traces are untouched. Chat sessions keep their rows but any
-- default commit reference is cleared by FK SET NULL when commits are deleted.
BEGIN;

DELETE FROM persona_head_move_audits;
DELETE FROM persona_heads;
DELETE FROM persona_profile_blocks;
DELETE FROM persona_documents;
DELETE FROM persona_version_commits;

COMMIT;
