-- RaynHost recurring Cashfree subscription payment event ledger.
-- Apply only to the preview database: raynhost-portal-dev.
-- Stores allowlisted payment references and outcomes only. Never store bank/card details.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS trial_subscription_payments (
  id TEXT PRIMARY KEY,
  enrollment_id TEXT NOT NULL REFERENCES trial_enrollments(id),
  provider TEXT NOT NULL CHECK (provider = 'cashfree'),
  provider_payment_id TEXT NOT NULL,
  merchant_payment_id TEXT,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'SUBSCRIPTION_PAYMENT_SUCCESS',
      'SUBSCRIPTION_PAYMENT_FAILED',
      'SUBSCRIPTION_PAYMENT_CANCELLED'
    )
  ),
  payment_type TEXT NOT NULL CHECK (payment_type = 'CHARGE'),
  status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'cancelled')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3 AND currency = upper(currency)),
  schedule_date TEXT,
  event_time TEXT,
  retry_attempts INTEGER NOT NULL DEFAULT 0 CHECK (retry_attempts >= 0),
  failure_reason TEXT,
  received_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(provider, provider_payment_id, event_type)
);

CREATE INDEX IF NOT EXISTS idx_trial_subscription_payments_enrollment
  ON trial_subscription_payments(enrollment_id, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_trial_subscription_payments_status
  ON trial_subscription_payments(status, received_at DESC);
