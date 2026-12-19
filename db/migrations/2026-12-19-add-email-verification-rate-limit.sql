-- Add a dedicated rate-limit action for email verification attempts.
-- Apply only to the preview database: raynhost-portal-dev.
PRAGMA foreign_keys = OFF;

CREATE TABLE customer_rate_limits_new (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL
    CHECK (action IN ('register', 'login', 'forgot_password', 'reset_password', 'verify_email')),
  scope_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

INSERT INTO customer_rate_limits_new (id, action, scope_hash, attempted_at)
SELECT id, action, scope_hash, attempted_at
FROM customer_rate_limits;

DROP TABLE customer_rate_limits;
ALTER TABLE customer_rate_limits_new RENAME TO customer_rate_limits;

CREATE INDEX IF NOT EXISTS idx_customer_rate_limits_scope_window
  ON customer_rate_limits(action, scope_hash, attempted_at);
CREATE INDEX IF NOT EXISTS idx_customer_rate_limits_cleanup
  ON customer_rate_limits(attempted_at);

PRAGMA foreign_keys = ON;
