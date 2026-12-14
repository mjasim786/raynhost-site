-- Add a short reservation window while payment authorization is pending.
-- Apply ONLY to preview D1: raynhost-portal-dev.
ALTER TABLE trial_enrollments
  ADD COLUMN authorization_expires_at INTEGER;
