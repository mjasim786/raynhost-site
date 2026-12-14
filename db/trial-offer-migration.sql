-- RaynHost first-25 Starter Local 14-day trial foundation.
-- Apply ONLY to the preview D1 database: raynhost-portal-dev.
-- Provider payment credentials and card/bank data must never be stored here.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS trial_offer_slots (
  slot_number INTEGER PRIMARY KEY CHECK (slot_number BETWEEN 1 AND 25),
  claimed_by_customer_id TEXT UNIQUE REFERENCES customers(id),
  claimed_at INTEGER,
  UNIQUE (slot_number, claimed_by_customer_id)
);

INSERT OR IGNORE INTO trial_offer_slots(slot_number) VALUES
  (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),
  (11),(12),(13),(14),(15),(16),(17),(18),(19),(20),
  (21),(22),(23),(24),(25);

CREATE TABLE IF NOT EXISTS trial_enrollments (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id),
  slot_number INTEGER NOT NULL UNIQUE,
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
    status IN (
      'pending_authorization', 'authorized', 'trialing', 'active',
      'cancelled', 'expired', 'payment_failed', 'refunded'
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
  FOREIGN KEY (slot_number, customer_id)
    REFERENCES trial_offer_slots(slot_number, claimed_by_customer_id),
  CHECK (
    (trial_starts_at IS NULL AND trial_ends_at IS NULL) OR
    (trial_starts_at IS NOT NULL AND trial_ends_at = trial_starts_at + 1209600)
  )
);

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_status_end
  ON trial_enrollments(status, trial_ends_at);

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_provider_subscription
  ON trial_enrollments(provider, provider_subscription_ref);

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_customer_status
  ON trial_enrollments(customer_id, status);
