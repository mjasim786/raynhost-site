# RaynHost customer portal database

This folder contains the initial Cloudflare D1 schema for the WordPress Hosting customer portal.

## Safety

- This schema is not connected to production and has not been applied to any database.
- Create a separate development D1 database first.
- Review the schema before applying it.
- Never commit credentials, API tokens, session secrets, or customer data.
- Authentication routes must not be enabled until a transactional email provider is configured for verification and password reset.

## Apply to a development database

From the repository root, after installing Wrangler and creating a development database:

```sh
npx wrangler d1 create raynhost-portal-dev
npx wrangler d1 execute raynhost-portal-dev --remote --file=db/schema.sql
```

Save the returned database ID in a local Wrangler configuration override or deployment environment. Do not put credentials in source control.

## Tables

- `customers`: customer identity and verified-email state
- `sessions`: hashed opaque session tokens and expiry
- `email_tokens`: single-use email verification and password-reset tokens
- `hosting_orders`: WordPress hosting orders and lifecycle state
- `invoices`: invoice records and payment state (no card data)
- `support_tickets` / `ticket_messages`: customer support
- `audit_events`: security-relevant administrative events

All timestamps are UTC Unix seconds. Monetary amounts are integer minor units (for example, paise or cents) with an explicit currency code.
