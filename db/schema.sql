PRAGMA foreign_keys = ON;

-- Customer accounts. Password hashes are produced server-side with a modern
-- password KDF; plaintext passwords are never stored.
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  avatar_data_url TEXT,
  email_verified_at INTEGER,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_customers_status_created
  ON customers(status, created_at);

-- Store only a cryptographic hash of the random session token.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER,
  ip_hash TEXT,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_customer
  ON sessions(customer_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry
  ON sessions(expires_at);

-- Store only hashes of high-entropy, single-use tokens.
CREATE TABLE IF NOT EXISTS email_tokens (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_email_tokens_customer_purpose
  ON email_tokens(customer_id, purpose, expires_at);

CREATE TABLE IF NOT EXISTS hosting_orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  service_type TEXT NOT NULL DEFAULT 'wordpress_hosting'
    CHECK (service_type = 'wordpress_hosting'),
  plan_id TEXT NOT NULL,
  plan_name_snapshot TEXT NOT NULL,
  billing_cycle TEXT NOT NULL CHECK (billing_cycle IN ('monthly', 'annual')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  domain_name TEXT,
  migration_required INTEGER NOT NULL DEFAULT 0
    CHECK (migration_required IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'awaiting_payment', 'paid', 'provisioning', 'active', 'suspended', 'cancelled', 'failed')),
  customer_notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_created
  ON hosting_orders(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status
  ON hosting_orders(status, created_at);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES hosting_orders(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  invoice_number TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'issued', 'paid', 'void', 'overdue', 'refunded')),
  issued_at INTEGER,
  due_at INTEGER,
  paid_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoices_customer_created
  ON invoices(customer_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_order_unique
  ON invoices(order_id);

-- Immutable billing details captured when an invoice is issued.
-- Kept separate from customer authentication/profile data.
CREATE TABLE IF NOT EXISTS invoice_billing_details (
  invoice_id TEXT PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  billing_name TEXT NOT NULL CHECK (length(trim(billing_name)) > 0),
  billing_email TEXT NOT NULL CHECK (length(trim(billing_email)) > 0),
  country_code TEXT NOT NULL CHECK (
    length(country_code) = 2 AND country_code = upper(country_code)
  ),
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  state_region TEXT,
  postal_code TEXT,
  tax_id_type TEXT CHECK (
    tax_id_type IS NULL OR tax_id_type IN ('gstin', 'vat', 'other')
  ),
  tax_id TEXT,
  created_at INTEGER NOT NULL,
  CHECK (
    (tax_id_type IS NULL AND tax_id IS NULL) OR
    (tax_id_type IS NOT NULL AND tax_id_type <> '' AND tax_id IS NOT NULL AND length(trim(tax_id)) > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_invoice_billing_details_country
  ON invoice_billing_details(country_code);

-- Payment provider references only. Never store card numbers, CVV, or bank credentials.
CREATE TABLE IF NOT EXISTS payment_events (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  provider TEXT NOT NULL,
  provider_event_id TEXT NOT NULL UNIQUE,
  provider_payment_id TEXT,
  event_type TEXT NOT NULL,
  verified_at INTEGER NOT NULL,
  payload_summary TEXT
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  order_id TEXT REFERENCES hosting_orders(id),
  subject TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'waiting_customer', 'resolved', 'closed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tickets_customer_updated
  ON support_tickets(customer_id, updated_at);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  author_type TEXT NOT NULL CHECK (author_type IN ('customer', 'admin', 'system')),
  author_id TEXT,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket_created
  ON ticket_messages(ticket_id, created_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_customer_id TEXT REFERENCES customers(id),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'admin', 'system')),
  event_type TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_events_created
  ON audit_events(created_at);

-- Customer-facing abuse protection. Scope identifiers are SHA-256 hashes;
-- raw IP addresses and email addresses are never stored in this table.
CREATE TABLE IF NOT EXISTS customer_rate_limits (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL
    CHECK (action IN ('register', 'login', 'forgot_password', 'reset_password', 'verify_email')),
  scope_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customer_rate_limits_scope_window
  ON customer_rate_limits(action, scope_hash, attempted_at);
CREATE INDEX IF NOT EXISTS idx_customer_rate_limits_cleanup
  ON customer_rate_limits(attempted_at);

-- Payment processing foundation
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

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_status_end
  ON trial_enrollments(status, trial_ends_at);

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_provider_subscription
  ON trial_enrollments(provider, provider_subscription_ref);

CREATE INDEX IF NOT EXISTS idx_trial_enrollments_customer_status
  ON trial_enrollments(customer_id, status);

-- Idempotent delivery tracking for the one-time pre-debit trial reminder.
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
