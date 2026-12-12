# RaynHost portal authentication and preview setup

## Implemented foundation

- Registration, sign-in, email verification, password reset, and a protected customer landing page.
- PBKDF2-SHA-256 password hashing (310,000 iterations).
- Single-use verification/reset tokens; only token hashes are stored.
- Random opaque session cookies (HttpOnly, Secure, SameSite=Lax); only session hashes are stored.
- Logout, server-side session revocation, customer profile endpoint.
- Resend API adapter for transactional messages.
- D1 schema for customers, sessions, tokens, WordPress Hosting orders, invoices, payment references, support tickets, and audit events.
- Separate preview Wrangler template; the live site's existing wrangler.jsonc is unchanged.
- Public static assets exclude backend source, SQL, Wrangler config, and internal docs.

GitHub Actions validation for the feature-branch commit completed successfully: JavaScript syntax checks and SQLite schema creation passed. This is not an independent security audit or live deployment.

## Resend sender

The Resend domain `notify.raynhost.com` has been verified by the account owner. Suggested sender: `RaynHost <no-reply@notify.raynhost.com>`.

Create a restricted sending-only Resend API key. Add it to the Cloudflare Worker as the secret `RESEND_API_KEY`; never commit it or expose it in browser JavaScript. Keep click/open tracking disabled for verification and password-reset messages.

## Isolated preview deployment

1. In Cloudflare, create a dedicated DEVELOPMENT D1 database named `raynhost-portal-dev`. Do not reuse production customer data.
2. Copy `wrangler.portal.example.jsonc` to a local `wrangler.portal.jsonc` (the local file is git-ignored).
3. Replace the placeholder D1 database ID and set `APP_ORIGIN` to the exact isolated preview URL.
4. Apply `db/schema.sql` to the development D1 database.
5. Set the Worker secret `RESEND_API_KEY` in the Cloudflare dashboard or with Wrangler.
6. Confirm `MAIL_FROM` is `RaynHost <no-reply@notify.raynhost.com>`.
7. Deploy the separate preview Worker using `npx wrangler deploy --config wrangler.portal.jsonc`.
8. Test registration, email delivery, verification, login, logout, and password reset on the preview URL.

Do not attach the production custom domain or change the existing Pages/Workers project during preview. The existing `wrangler.jsonc`, production branch, DNS, and incoming email routing must remain unchanged.

## Before public launch

- Add Cloudflare Turnstile and robust per-IP/per-account rate limiting to authentication endpoints.
- Add admin authentication with MFA and role-based authorization before building admin operations.
- Complete independent security review, abuse handling, monitoring, and recovery testing.
- Implement and test customer order, invoice, support, payment webhook verification, and WordPress provisioning workflows. The database tables alone do not provide these workflows.
- Test email deliverability and ensure sender-domain DNS changes do not overwrite existing mail records.

## Current deployment status

- Resend domain: verified (confirmed by the account owner's screenshot).
- Feature-branch automated validation: passed.
- Dedicated Cloudflare D1 database: not yet created.
- Cloudflare Worker secret: not yet configured.
- Preview Worker: not deployed.
- Production website: unchanged; no merge, DNS edit, or production deployment has been performed.
