-- RaynHost administrator MFA migration. Apply once to raynhost-portal-dev only.
PRAGMA foreign_keys = ON;
ALTER TABLE admin_users ADD COLUMN mfa_secret_enc TEXT;
ALTER TABLE admin_users ADD COLUMN mfa_enabled_at INTEGER;
CREATE TABLE IF NOT EXISTS admin_mfa_challenges (
 id TEXT PRIMARY KEY,
 admin_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_admin_mfa_challenges_expiry ON admin_mfa_challenges(expires_at);
CREATE TABLE IF NOT EXISTS admin_recovery_codes (
 id TEXT PRIMARY KEY,
 admin_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_admin_recovery_codes_admin ON admin_recovery_codes(admin_id,used_at);
