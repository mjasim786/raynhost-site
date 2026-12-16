-- Add the customer's Indian mobile number for Cashfree hosted mandate checkout.
-- Safe for existing preview trial records; no existing data is overwritten.
ALTER TABLE trial_enrollments ADD COLUMN customer_phone TEXT;
