# RaynHost portal authentication and preview setup

## Implemented API foundation

- Registration with PBKDF2-SHA-256 password hashing (310,000 iterations)
- Single-use email-verification tokens (only token hashes stored)
- Login only after email verification
- Random opaque session cookies (HttpOnly, Secure, SameSite=Lax); only hashes stored
- Logout and server-side session revocation
- Generic password-reset response and one-hour single-use reset tokens
- Password reset revokes existing sessions
- Customer profile endpoint
- POST origin validation and response security headers
- Resend transactional-email API adapter

This is a development foundation, not a production security sign-off. Before public launch, add Cloudflare Turnstile, robust rate limiting, admin MFA/RBAC, monitoring, abuse handling, and independent security testing.

## Isolated preview setup

1. Create a dedicated DEVELOPMENT D1 database named raynhost-portal-dev. Do not reuse production data.
2. Copy wrangler.portal.example.jsonc to wrangler.portal.jsonc locally (this local file is git-ignored).
3. Replace the development database ID and APP_ORIGIN with the isolated preview URL.
4. Apply db/schema.sql to the development database.
5. Add RESEND_API_KEY as a Cloudflare Worker secret.
6. Set MAIL_FROM to a sender address on a verified Resend domain.
7. Set MAIL_FROM to `RaynHost <no-reply@notify.raynhost.com>` in the local preview config. This is a non-secret sender identity; only use it after Resend verifies the domain.\n8. Deploy with: npx wrangler deploy --config wrangler.portal.jsonc

The existing wrangler.jsonc remains unchanged. Do not attach raynhost.com as a custom domain. Use a separate workers.dev preview URL.

## Transactional email

Resend is the selected API adapter. Create an account, add `notify.raynhost.com` as a sending domain, verify the exact DNS records Resend provides, and create a restricted sending-only API key. Suggested From address: `RaynHost <no-reply@notify.raynhost.com>`. Keep click/open tracking disabled for security-sensitive verification and password-reset links. Store the key only as a Worker secret; never commit it or expose it in browser JavaScript.

Domain verification requires DNS records. Review proposed records against the current Cloudflare DNS zone before adding anything. Preserve existing MX, SPF, DKIM, DMARC, and mailbox-routing records. If an SPF TXT record already exists at the same hostname, merge the provider include into that record rather than publishing a second SPF record. Do not change nameservers or incoming-mail routes.

## Not yet deployed

- Registration, login, verify, reset, and dashboard HTML pages remain to be built and linked from the storefront.
- Orders, invoices, tickets, and payment tables exist, but customer workflows and payment webhooks are not implemented.
- Email verification cannot function until sender verification and secrets are configured.
- No database, secret, DNS record, or deployment has been created by this code change.
- The live website configuration and production branch are untouched.

Deploy only after database, sender, secrets, and preview origin are configured. Test all auth flows on the isolated workers.dev URL before considering production integration.
