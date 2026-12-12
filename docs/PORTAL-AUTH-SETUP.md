# RaynHost portal authentication and isolated preview setup

## Implemented foundation

- Registration, sign-in, email verification, password reset, and a protected customer landing page.
- PBKDF2-SHA-256 password hashing (310,000 iterations).
- Single-use verification/reset tokens; only token hashes are stored.
- Random opaque session cookies (HttpOnly, Secure, SameSite=Lax); only session hashes are stored.
- Logout, server-side session revocation, customer profile endpoint.
- Resend API adapter for transactional messages.
- D1 schema for customers, sessions, tokens, WordPress Hosting orders, invoices, payment references, support tickets, and audit events.
- Separate preview Wrangler configuration template; the live site's existing wrangler.jsonc is unchanged.
- Public static assets exclude backend source, SQL, docs, and Wrangler configuration.
- Preview configuration explicitly routes /api/* through the Worker before static asset lookup.

GitHub Actions validation passed for JavaScript syntax and SQLite schema creation. This is not an independent security audit or a live deployment.

## Resend sender

The account owner confirmed that Resend has verified `notify.raynhost.com`. Use:
`RaynHost <no-reply@notify.raynhost.com>`.

Create a restricted sending-only Resend API key. Add it to the Cloudflare Worker as the secret `RESEND_API_KEY`; never commit it or expose it in browser JavaScript. Keep click/open tracking disabled for verification and password-reset messages.

## Isolated preview setup (Windows PowerShell)

Use the development D1 database only. The owner supplied its ID separately; paste that ID into the local, git-ignored Wrangler config. Do not commit the actual ID or any secrets.

1. Clone the feature branch:
   ```powershell
   git clone --branch feature/client-portal-foundation https://github.com/mjasim786/raynhost-site.git
   cd raynhost-site
   ```

2. Install current Node.js LTS from https://nodejs.org/ if needed, then create the local config:
   ```powershell
   Copy-Item wrangler.portal.example.jsonc wrangler.portal.jsonc
   notepad wrangler.portal.jsonc
   ```

3. In `wrangler.portal.jsonc`, replace `REPLACE_WITH_DEVELOPMENT_DATABASE_ID` with the supplied `raynhost-portal-dev` database ID. Leave the Worker name as `raynhost-portal-preview`. The local config is excluded by `.gitignore` and must not be committed.

4. Authenticate Wrangler:
   ```powershell
   npx wrangler@latest login
   ```

5. Apply the schema to the remote DEVELOPMENT D1 database:
   ```powershell
   npx wrangler@latest d1 execute raynhost-portal-dev --remote --file=.\db\schema.sql --config .\wrangler.portal.jsonc
   ```
   This is intended for the newly created empty development database. Do not run it against a production database or a database containing customer data.

6. Add the Resend API key as a Worker secret. Wrangler prompts for the value:
   ```powershell
   npx wrangler@latest secret put RESEND_API_KEY --config .\wrangler.portal.jsonc
   ```
   Paste the Resend sending-only API key into the prompt, not into a command line, file, GitHub, or chat.

7. First preview deployment:
   ```powershell
   npx wrangler@latest deploy --config .\wrangler.portal.jsonc
   ```
   Wrangler prints the unique `workers.dev` URL for `raynhost-portal-preview`. Copy the origin only (for example, `https://raynhost-portal-preview.<your-workers-subdomain>.workers.dev`).

8. Open local `wrangler.portal.jsonc` again and replace `REPLACE_WITH_PORTAL_PREVIEW_HOST` in `APP_ORIGIN` with that exact origin. Do not add a trailing slash. Deploy again:
   ```powershell
   npx wrangler@latest deploy --config .\wrangler.portal.jsonc
   ```

9. Confirm the Worker health endpoint:
   ```
   https://YOUR-WORKER-URL.workers.dev/api/health
   ```
   Expected response: JSON with `ok: true` and `service: "raynhost-portal"`.

## Preview test sequence

Use an email inbox you control and a unique test account. Do not invite customers to this preview.

1. Open `/register.html`, register with a valid name, email, and password (minimum 12 characters).
2. Confirm Resend receives the verification email from `no-reply@notify.raynhost.com`.
3. Open the verification link and confirm the page reports success.
4. Sign in at `/login.html`; confirm it redirects to `/portal.html`.
5. Refresh the dashboard and confirm the session remains active.
6. Sign out; confirm the dashboard redirects to sign-in.
7. Use `/forgot-password.html`, open the reset email, set a new password, and confirm the old password no longer works.
8. Test invalid, expired, and already-used verification/reset links.

If the API returns an origin error, check that `APP_ORIGIN` exactly matches the deployed preview origin (scheme and host, no trailing slash), then redeploy.

## Safety boundaries

- Do not merge PR #1 or connect a custom production domain during preview.
- Do not change the existing production `wrangler.jsonc`, production branch, root domain, nameservers, MX, SPF, DKIM, or incoming email routing.
- Keep the preview D1 database separate from production customer data.
- Do not put API keys in Git or browser code.
- The `run_worker_first: ["/api/*"]` rule is required so API calls reach the Worker instead of being served as static assets.
- The current code is an authentication foundation, not a complete hosting billing system.

## Before public launch

- Add Cloudflare Turnstile and robust per-IP/per-account rate limiting to authentication endpoints.
- Review token consumption for race safety and add abuse controls/monitoring.
- Add admin authentication with MFA and role-based authorization before building admin operations.
- Complete independent security review, abuse handling, monitoring, and recovery testing.
- Implement and test customer order, invoice, support, payment webhook verification, and WordPress provisioning workflows. Database tables alone do not provide these workflows.
- Test email deliverability and ensure sender-domain DNS changes do not overwrite existing mail records.

## Current status

- Resend domain: verified by the account owner.
- Development D1 database: created; database ID supplied by the owner.
- D1 schema: not yet applied by the owner.
- Preview Wrangler template: updated with Worker-first API routing.
- Worker secret: not yet configured.
- Preview Worker: not yet deployed.
- Production website: unchanged; no merge, production deployment, custom-domain change, or email DNS change has been performed.
