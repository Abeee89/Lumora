-- M14 data export and account deletion (MILESTONES.md M14; DATA-DICTIONARY.md section 2).
-- `users.deletion_requested_at` already exists in 0002_auth_and_profile.sql, so this
-- migration only adds the two tables the M14 card names.

-- Export requests (FR-130..132). One row per request; the worker fills status, progress,
-- file key and sizes as the job advances. The partial unique index enforces the business
-- quota "at most one running export per user" (PROF-05, AC-FR-132-2) in the database.

CREATE TABLE IF NOT EXISTS data_exports (
  id               uuid      PRIMARY KEY,
  user_id          uuid      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  format           text      NOT NULL CHECK (format IN ('csv', 'json')),
  status           text      NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  snapshot_at      timestamptz NOT NULL,
  progress_percent smallint  NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  file_key         text,
  file_bytes       bigint,
  expires_at       timestamptz,
  error_code       text,
  completed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- The file key exists exactly when the export finished (DATA-DICTIONARY data_exports).
  CONSTRAINT data_exports_file_key_check
    CHECK ((status = 'completed') = (file_key IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS data_exports_one_running_idx
  ON data_exports (user_id) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS data_exports_user_created_idx
  ON data_exports (user_id, created_at DESC, id DESC);

-- Deletion register (BR-032, NFR-104). Intentionally no foreign key to `users`: the row
-- must survive the `DELETE FROM users` the purge job performs, so a restore can replay it.
-- Retained until 35 days after `purged_at` (NFR-031).

CREATE TABLE IF NOT EXISTS account_deletion_log (
  user_id      uuid      PRIMARY KEY,
  requested_at timestamptz NOT NULL,
  purged_at    timestamptz
);
