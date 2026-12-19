-- RaynHost invoice billing snapshot migration.
-- Apply only to the preview database: raynhost-portal-dev.
-- Stores billing details as an immutable invoice-time snapshot, separate from login data.
-- Do not store payment credentials or card data.

PRAGMA foreign_keys = ON;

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
