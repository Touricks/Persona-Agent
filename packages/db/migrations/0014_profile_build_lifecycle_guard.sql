-- Profile Build run lifecycle guard (task 086): running-lease columns on profile_build_runs and the new
-- worker_heartbeats liveness table. The lease columns (lease_expires_at/lease_owner) let the worker's
-- renewal timer stamp a TTL on the running run so the API-process sweeper can reclaim a zombie running run
-- (worker killed mid-build) as failed with RUN_LEASE_EXPIRED; they are operator/runtime state and stay out
-- of every profile_build_run DTO mapper (the row mappers list columns explicitly, so new columns never leak).
-- worker_heartbeats is the DB-only worker liveness signal: the worker upserts one row per instance
-- ({hostname}:{pid}) every ~15s after a successful Redis ping, and the API POST /profile-builds health gate
-- reads its freshness (last_seen_at recency AND queues ? 'profile-build').
-- Per the 0006/0011/0013 bootstrap-sync convention the same columns and table are mirrored into the evergreen
-- 0000 bootstrap (which fresh test schemas apply on their own), so 0000-only test schemas match
-- 0000-through-0014 migrated databases.

ALTER TABLE profile_build_runs
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS lease_owner text;

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  id text PRIMARY KEY,
  worker_name text NOT NULL,
  queues jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE worker_heartbeats IS 'DB-only worker liveness signal (task 086): worker upserts one row per instance after a successful Redis ping; the API POST health gate reads freshness. Not product truth.';
