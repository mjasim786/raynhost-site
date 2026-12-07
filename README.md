# Shared WordPress Hosting Storefront (\$0 Bootstrap Edition)

A zero-dependency static storefront and legal/onboarding website designed for a solo founder launching a **web-only shared WordPress hosting** business for local businesses using a **pre-sell-first** strategy.

---

## Included Files

- `index.html` — Landing page, value proposition, web-only email clarity, monthly/annual pricing grid, 3-step onboarding, FAQ accordion, and reservation modal.
- `site-config.js` — Single configuration file for brand name, support email, currency, plan pricing/specs, FAQs, and order capture mode.
- `app.js` — Dynamic UI hydration, billing toggle, accessible modal, FAQ accordion, and order handler (`mailto`, `form_endpoint`, or `payment_link`).
- `styles.css` — Responsive design system with CSS variables for quick rebranding.
- `terms.html`, `aup.html`, `privacy.html`, `support-scope.html` — Legal and solo-founder support boundary pages.

---

## 1. Customize Your Brand & Pricing (`site-config.js`)

Open `site-config.js` and edit:
1. `brand.name`, `brand.shortName`, `brand.tagline`, and `brand.supportEmail`.
2. `currency.symbol`, `currency.code`, and `plans` pricing/resource specs.
3. `orderHandler.mode`:
   - `"mailto"` (default, \$0): Generates a clean reservation summary + copy button + email draft link.
   - `"form_endpoint"`: Paste a free Web3Forms or Formspree URL into `orderHandler.formEndpoint`.
   - `"payment_link"`: Paste your Stripe, PayPal, or Razorpay checkout URLs into `paymentLinkMonthly` and `paymentLinkAnnual` for each plan.

---

## 2. Deploy for \$0

### Option A: Cloudflare Pages (Recommended)
1. Push this folder to a free GitHub/GitLab repository (or upload directly in the Cloudflare Pages dashboard).
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages**, select **Direct Upload** or connect your repo.
3. Set **Build command** to blank (none) and **Build output directory** to `/`.
4. Deploy—you immediately get a free `*.pages.dev` HTTPS URL (and can connect your domain later at zero hosting cost).

### Option B: GitHub Pages
1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages → Build and deployment → Deploy from a branch** (`main` / `/root`).

---

## 3. First Customer Runbook (Pre-Sell → Production VPS)

Once your first 1–2 annual clients reserve and pay:
1. Rent a \$5–\$15/mo VPS (e.g., Hetzner, DigitalOcean, Vultr, or Linode) in the region closest to your local business customers.
2. Install an open-source control panel (**HestiaCP** or **CyberPanel**) + **FOSSBilling** for automated invoicing/suspension.
3. Put **Cloudflare Free** in front of client domains for DNS and SSL.
4. Configure daily off-site backups via `rclone` to a free/low-cost object storage bucket (e.g., Cloudflare R2 free tier).
5. Point client email DNS records (MX, SPF, DKIM) to their Zoho Mail / Google Workspace / Microsoft 365 account.

---

## Local Preview

Since this storefront uses zero external build tools or ES module imports, you can open `index.html` directly in any browser, or run a static server (such as `python -m http.server 8080` or `npx serve`) and visit `http://localhost:8080`.
