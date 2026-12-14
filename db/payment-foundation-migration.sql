-- RaynHost payment foundation migration.
-- Apply only to the preview database: raynhost-portal-dev.
-- This migration stores payment references and webhook processing metadata only.
-- Never store card numbers, CVV, bank credentials, access tokens, or raw webhook secrets.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  order_id TEXT NOT NULL REFERENCES hosting_orders(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  provider TEXT NOT NULL CHECK (provider IN ('cashfree', 'paypal')),
  payment_method TEXT NOT NULL CHECK (
    payment_method IN ('upi', 'card', 'netbanking', 'wallet', 'paypal', 'other')
  ),
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_order_id TEXT,
  provider_payment_id TEXT,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3 AND currency = upper(currency)),
  status TEXT NOT NULL DEFAULT 'created' CHECK (
    status IN ('created', 'pending', 'authorized', 'succeeded', 'failed', 'cancelled', 'partially_refunded', 'refunded')
  ),
  failure_code TEXT,
  failure_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  paid_at INTEGER,
  refunded_at INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_order
  ON payments(provider, provider_order_id)
  WHERE provider_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_payment
  ON payments(provider, provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_invoice_created
  ON payments(invoice_id, created_at);

CREATE INDEX IF NOT EXISTS idx_payments_customer_created
  ON payments(customer_id, created_at);

CREATE INDEX IF NOT EXISTS idx_payments_order_created
  ON payments(order_id, created_at);

CREATE INDEX IF NOT EXISTS idx_payments_status_updated
  ON payments(status, updated_at);

-- Store webhook delivery identifiers and processing outcomes for replay protection.
-- payload_summary must contain only a deliberately allowlisted, non-sensitive summary.
CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('cashfree', 'paypal')),
  provider_event_id TEXT NOT NULL,
  payment_id TEXT REFERENCES payments(id),
  event_type TEXT NOT NULL,
  signature_verified INTEGER NOT NULL CHECK (signature_verified IN (0, 1)),
  processing_status TEXT NOT NULL DEFAULT 'received' CHECK (
    processing_status IN ('received', 'processed', 'ignored', 'failed')
  ),
  payload_summary TEXT,
  received_at INTEGER NOT NULL,
  processed_at INTEGER,
  UNIQUE(provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_payment
  ON payment_webhook_events(payment_id, received_at);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_status
  ON payment_webhook_events(processing_status, received_at);
