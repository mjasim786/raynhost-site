-- Expand customer login rate limiting on the preview database.
-- Preserve existing registration/password-reset attempt history.
-- Apply to raynhost-portal-dev only; do not run against production without approval.

PRAGMA foreign_keys = ON;

ALTER TABLE customer_rate_limits RENAME TO customer_rate_limits_legacy;

CREATE TABLE customer_rate_limits (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL
    CHECK (action IN ('register', 'login', 'forgot_password', 'reset_password')),
  scope_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

INSERT INTO customer_rate_limits (id, action, scope_hash, attempted_at)
SELECT id, action, scope_hash, attempted_at
FROM customer_rate_limits_legacy;

DROP TABLE customer_rate_limits_legacy;

CREATE INDEX idx_customer_rate_limits_scope_window
  ON customer_rate_limits(action, scope_hash, attempted_at);
CREATE INDEX idx_customer_rate_limits_cleanup
  ON customer_rate_limits(attempted_at);
