-- RaynHost trial expiry status migration.
-- Apply ONLY to preview D1 database raynhost-portal-dev.
-- Adds a terminal trial_expired state so completed trials cannot be retried
-- as abandoned authorization reservations. Existing slot ownership is preserved.
PRAGMA foreign_keys = ON;

CREATE TABLE trial_enrollments_expiry_new (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id),
  slot_number INTEGER NOT NULL REFERENCES trial_offer_slots(slot_number),
  plan_id TEXT NOT NULL DEFAULT 'starter' CHECK (plan_id = 'starter'),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3 AND currency = upper(currency)),
  provider TEXT NOT NULL CHECK (provider IN ('cashfree', 'paypal')),
  provider_customer_ref TEXT,
  provider_subscription_ref TEXT,
  provider_authorization_ref TEXT,
  provider_payment_method_ref TEXT,
  customer_phone TEXT,
  provider_session_ref TEXT,
  provider_session_expires_at INTEGER,
  status TEXT NOT NULL DEFAULT 'pending_authorization' CHECK (
    status IN (
      'pending_authorization', 'authorized', 'trialing', 'active',
      'cancelled', 'expired', 'trial_expired', 'payment_failed', 'refunded'
    )
  ),
  consent_version TEXT NOT NULL,
  consent_text_hash TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  trial_starts_at INTEGER,
  trial_ends_at INTEGER,
  first_charge_at INTEGER,
  first_charge_notice_sent_at INTEGER,
  first_charge_notice_status TEXT CHECK (first_charge_notice_status IS NULL OR first_charge_notice_status IN ('pending', 'sent', 'failed')),
  next_billing_at INTEGER,
  cancelled_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  authorization_expires_at INTEGER,
  CHECK (
    (trial_starts_at IS NULL AND trial_ends_at IS NULL) OR
    (trial_starts_at IS NOT NULL AND trial_ends_at = trial_starts_at + 1209600)
  )
);

INSERT INTO trial_enrollments_expiry_new (
  id, customer_id, slot_number, plan_id, billing_cycle, amount_minor, currency, provider,
  provider_customer_ref, provider_subscription_ref, provider_authorization_ref, provider_payment_method_ref,
  customer_phone, provider_session_ref, provider_session_expires_at, status,
  consent_version, consent_text_hash, consented_at, trial_starts_at, trial_ends_at,
  first_charge_at, first_charge_notice_sent_at, first_charge_notice_status, next_billing_at,
  cancelled_at, created_at, updated_at, authorization_expires_at
)
SELECT
  id, customer_id, slot_number, plan_id, billing_cycle, amount_minor, currency, provider,
  provider_customer_ref, provider_subscription_ref, provider_authorization_ref, provider_payment_method_ref,
  customer_phone, provider_session_ref, provider_session_expires_at, status,
  consent_version, consent_text_hash, consented_at, trial_starts_at, trial_ends_at,
  first_charge_at, first_charge_notice_sent_at, first_charge_notice_status, next_billing_at,
  cancelled_at, created_at, updated_at, authorization_expires_at
FROM trial_enrollments;

DROP TABLE trial_enrollments;
ALTER TABLE trial_enrollments_expiry_new RENAME TO trial_enrollments;

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_status_end
  ON trial_enrollments(status, trial_ends_at);
CREATE INDEX IF NOT EXISTS idx_trial_enrollments_provider_subscription
  ON trial_enrollments(provider, provider_subscription_ref);
CREATE INDEX IF NOT EXISTS idx_trial_enrollments_customer_status
  ON trial_enrollments(customer_id, status);
CREATE INDEX IF NOT EXISTS idx_trial_enrollments_slot
  ON trial_enrollments(slot_number);

PRAGMA foreign_key_check;
