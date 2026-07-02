-- Enforce the 15-character workspace display name product limit on existing rows.
-- Idempotent data-only migration: re-running never changes already-conforming names.
UPDATE workspaces
   SET display_name = left(trim(display_name), 15),
       updated_at = now()
 WHERE char_length(trim(display_name)) > 15
    OR display_name <> trim(display_name);
