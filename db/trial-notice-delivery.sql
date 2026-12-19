-- Apply only to the preview database: raynhost-portal-dev.
-- Tracks one-time pre-debit reminder delivery and safe retries.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS trial_notice_deliveries (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL UNIQUE REFERENCES trial_enrollments(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at INTEGER,
  last_error_code TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  sent_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_trial_notice_deliveries_retry
  ON trial_notice_deliveries(status, next_attempt_at, updated_at);

PRAGMA foreign_key_check;
