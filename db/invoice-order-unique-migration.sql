-- RaynHost one-invoice-per-order constraint.
-- Apply only to the preview database: raynhost-portal-dev.
-- Existing invoices must be reviewed before applying if any exist.
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_order_unique
  ON invoices(order_id);
