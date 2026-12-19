# RaynHost platform implementation plan

## Repository baseline
- Production branch: `main`
- Website: static HTML, CSS, and browser JavaScript
- Existing storefront: shared WordPress hosting plans
- Existing order flow: browser-generated email reservation summary (`mailto`); it does not persist customer accounts, orders, invoices, or payments.
- Existing `wrangler.jsonc`: Cloudflare Workers static assets configuration.

## Target architecture ($0 initial tier, subject to provider limits)
- Cloudflare Workers: API and static asset delivery
- Cloudflare D1: customer, session, product, order, invoice, and ticket records
- Cloudflare Turnstile: bot mitigation on public forms
- Cloudflare Access or equivalent protected admin entry point, plus server-side role checks
- Existing RaynHost email provider: transactional messages only after its sending capability is confirmed
- Oracle Cloud Always Free: optional development/automation host; not a customer hosting fleet and not a production availability guarantee

## Delivery phases
1. Preserve and deploy the current static site; verify build output and domain routing without changing production DNS until the preview works.
2. Add a versioned Worker API and D1 migrations on a feature branch.
3. Implement secure registration, email verification, login, session rotation, password reset, and rate limiting.
4. Implement customer and administrator portals with server-side authorization.
5. Implement service catalogue, order lifecycle, invoices, payment-provider integration, and support tickets.
6. Add provisioning adapters only after commercial hosting infrastructure and provider APIs are selected.
7. Add backups, monitoring, audit logs, recovery procedures, and production security review.

## Safety and launch constraints
- Never put secrets or database credentials in browser JavaScript or commit them to Git.
- Do not collect card details directly; use a payment provider's hosted checkout.
- Do not activate or advertise hosting capacity until actual server resources, backups, isolation, abuse handling, and support are available.
- Keep changes on this feature branch until reviewed and approved; do not deploy to the live domain as part of scaffolding.
- Free-tier quotas, fair-use rules, regional capacity, and provider eligibility apply. A $0 target is for the initial portal and development environment, not a guarantee of free commercial hosting operations.

## Product decisions still required
- Confirm whether the live catalogue should offer only shared WordPress hosting, or Web Hosting, VPS Hosting, and Cloud Hosting as separate products.
- Confirm the email service's ability to send transactional verification and notification messages.
- Confirm which payment gateway and supported currencies should be used before enabling checkout.
