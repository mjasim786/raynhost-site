-- Store the short-lived Cashfree hosted-checkout session for safe resume.
-- Existing trial reservations and provider references are preserved.
ALTER TABLE trial_enrollments ADD COLUMN provider_session_ref TEXT;
ALTER TABLE trial_enrollments ADD COLUMN provider_session_expires_at INTEGER;
