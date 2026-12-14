-- Rebuild trial enrollment references so expired pending reservations can release a slot.
-- Apply ONLY to preview D1: raynhost-portal-dev.
-- This preserves enrollment rows and adds the 30-minute authorization reservation expiry.

ALTER TABLE trial_enrollments ADD COLUMN authorization_expires_at INTEGER;

DROP INDEX IF EXISTS idx_trial_enrollments_status_end;
DROP INDEX IF EXISTS idx_trial_enrollments_provider_subscription;
DROP INDEX IF EXISTS idx_trial_enrollments_customer_status;

ALTER TABLE trial_enrollments RENAME TO trial_enrollments_old;

CREATE TABLE trial_enrollments (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id),
  slot_number INTEGER NOT NULL UNIQUE REFERENCES trial_offer_slots(slot_number),
  plan_id TEXT NOT NULL DEFAULT 'starter' CHECK (plan_id = 'starter'),
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
  amount_minor INTEGER NOT NULL CHECK (
    (billing_cycle = 'monthly' AND amount_minor = 900) OR
    (billing_cycle = 'annual' AND amount_minor = 9000)
  ),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  provider TEXT NOT NULL CHECK (provider IN ('cashfree', 'paypal')),
  provider_customer_ref TEXT,
  provider_subscription_ref TEXT,
  provider_authorization_ref TEXT,
  provider_payment_method_ref TEXT,
  status TEXT NOT NULL DEFAULT 'pending_authorization' CHECK (
    status IN ('pending_authorization','authorized','trialing','active','cancelled','expired','payment_failed','refunded')
  ),
  consent_version TEXT NOT NULL,
  consent_text_hash TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  trial_starts_at INTEGER,
  trial_ends_at INTEGER,
  first_charge_at INTEGER,
  first_charge_notice_sent_at INTEGER,
  first_charge_notice_status TEXT CHECK (
    first_charge_notice_status IS NULL OR
    first_charge_notice_status IN ('pending','sent','failed')
  ),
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

INSERT INTO trial_enrollments (
  id,customer_id,slot_number,plan_id,billing_cycle,amount_minor,currency,
  provider,provider_customer_ref,provider_subscription_ref,
  provider_authorization_ref,provider_payment_method_ref,status,
  consent_version,consent_text_hash,consented_at,trial_starts_at,trial_ends_at,
  first_charge_at,first_charge_notice_sent_at,first_charge_notice_status,
  next_billing_at,cancelled_at,created_at,updated_at,authorization_expires_at
)
SELECT
  id,customer_id,slot_number,plan_id,billing_cycle,amount_minor,currency,
  provider,provider_customer_ref,provider_subscription_ref,
  provider_authorization_ref,provider_payment_method_ref,status,
  consent_version,consent_text_hash,consented_at,trial_starts_at,trial_ends_at,
  first_charge_at,first_charge_notice_sent_at,first_charge_notice_status,
  next_billing_at,cancelled_at,created_at,updated_at,authorization_expires_at
FROM trial_enrollments_old;

DROP TABLE trial_enrollments_old;

CREATE INDEX idx_trial_enrollments_status_end
  ON trial_enrollments(status, trial_ends_at);
CREATE INDEX idx_trial_enrollments_provider_subscription
  ON trial_enrollments(provider, provider_subscription_ref);
CREATE INDEX idx_trial_enrollments_customer_status
  ON trial_enrollments(customer_id, status);
