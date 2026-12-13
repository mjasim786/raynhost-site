-- RaynHost customer registration and password-reset rate limiting
-- Apply this once to the PREVIEW database: raynhost-portal-dev.

CREATE TABLE IF NOT EXISTS customer_rate_limits (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL
    CHECK (action IN ('register', 'forgot_password', 'reset_password')),
  scope_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customer_rate_limits_scope_window
  ON customer_rate_limits(action, scope_hash, attempted_at);

CREATE INDEX IF NOT EXISTS idx_customer_rate_limits_cleanup
  ON customer_rate_limits(attempted_at);
