/**
 * Central configuration for your zero-cost shared WordPress hosting storefront.
 * Edit this single file to update your brand name, contact email, pricing, and checkout mode.
 */
window.SITE_CONFIG = {
  brand: {
    name: "RaynHost",
    shortName: "RaynHost",
    initials: "RH",
    domain: "raynhost.com",
    tagline: "Fast, Worry-Free WordPress Hosting for Local Businesses",
    supportEmail: "support@raynhost.com",
    salesEmail: "sales@raynhost.com",
    billingEmail: "billing@raynhost.com",
    regionNote: "raynhost.com • Managed Cloud & WordPress Hosting",
    onboardingWindow: "after team confirmation",
    copyrightYear: new Date().getFullYear()
  },

  currency: { annualDiscountMonthsFree: 2, annualBadgeText: "Save 2 months free", defaultCode: "USD" },
  currencies: [
    { code: "INR", label: "INR — Indian Rupee", prices: { starter: 249, business: 499, managed: 999 } },
    { code: "USD", label: "USD — US Dollar", prices: { starter: 7, business: 15, managed: 29 } },
    { code: "EUR", label: "EUR — Euro", prices: { starter: 7.50, business: 14.99, managed: 27.99 } },
    { code: "GBP", label: "GBP — British Pound", prices: { starter: 6.50, business: 12.99, managed: 27.99 } },
    { code: "AUD", label: "AUD — Australian Dollar", prices: { starter: 10, business: 22, managed: 42 } },
    { code: "CAD", label: "CAD — Canadian Dollar", prices: { starter: 10, business: 21, managed: 40 } },
    { code: "SGD", label: "SGD — Singapore Dollar", prices: { starter: 10, business: 20, managed: 39 } },
    { code: "JPY", label: "JPY — Japanese Yen", prices: { starter: 1100, business: 2200, managed: 4400 } },
    { code: "CHF", label: "CHF — Swiss Franc", prices: { starter: 7, business: 14, managed: 27 } },
    { code: "NZD", label: "NZD — New Zealand Dollar", prices: { starter: 12, business: 24, managed: 47 } }
  ],

  plans: [
    {
      id: "starter",
      name: "Starter Local",
      badge: "",
      description: "Ideal for a single local business brochure site, portfolio, or landing page.",
      monthlyPrice: 7,
      paymentLinkMonthly: "",
      paymentLinkAnnual: "",
      featured: false,
      ctaLabel: "Start Free Trial",
      specs: [
        "1 WordPress website",
        "10 GB NVMe SSD storage",
        "Up to ~15,000 monthly visits",
        "Free SSL certificate (Auto-renewed)",
        "Daily off-site backups (7-day retention)",
        "Cloudflare DNS & DDoS protection setup"
      ],
      exclusionsNote: "Web-only hosting (connect Zoho Mail, Google Workspace, or M365)"
    },
    {
      id: "business",
      name: "Business WordPress",
      badge: "Most Popular",
      description: "Built for growing local businesses with booking forms, blogs, or WooCommerce catalogs.",
      monthlyPrice: 15,
      paymentLinkMonthly: "",
      paymentLinkAnnual: "",
      featured: true,
      ctaLabel: "Start Free Trial",
      specs: [
        "Up to 3 WordPress websites",
        "25 GB NVMe SSD storage",
        "Up to ~50,000 monthly visits",
        "Free SSL + LiteSpeed/Nginx page caching",
        "Daily off-site backups (14-day retention)",
        "1 free website migration from your old host"
      ],
      exclusionsNote: "Web-only hosting • Priority 1-business-day founder ticket support"
    },
    {
      id: "managed",
      name: "Managed Care + Hosting",
      badge: "Hands-Off",
      description: "Hosting plus monthly WordPress core/plugin updates and uptime checks done for you.",
      monthlyPrice: 29,
      paymentLinkMonthly: "",
      paymentLinkAnnual: "",
      featured: false,
      ctaLabel: "Start Free Trial",
      specs: [
        "Up to 5 WordPress websites",
        "50 GB NVMe SSD storage",
        "Up to ~120,000 monthly visits",
        "Weekly WordPress core & plugin updates",
        "Daily off-site backups (30-day retention)",
        "Up to 2 free migrations + uptime alerts"
      ],
      exclusionsNote: "Web-only hosting • Includes 30 min/mo minor content/layout tweaks"
    }
  ],

  faqs: [
    {
      question: "Who can claim the 14-day free hosting offer?",
      answer:
        "The offer is limited to the first 25 eligible customers and applies only to Starter Local. You may choose monthly or annual billing at the price shown in your selected currency. A valid payment method and recurring-payment authorization are required before activation. No hosting charge is collected during the 14-day trial. A pre-debit notification will be sent at least 24 hours before the first charge where required, with an opportunity to cancel. Unless you cancel before the trial ends, the selected amount is charged automatically and the subscription renews on the selected cycle."
    },
    {
      question: "Why don't you include email accounts on the hosting server?",
      answer:
        "Shared hosting email servers frequently suffer from spam blacklists caused by neighboring accounts. By keeping your website strictly on fast web-only servers and connecting dedicated email (like Zoho Mail, Google Workspace, or Microsoft 365), your business invoices and customer replies actually land in the inbox—and your website stays faster."
    },
    {
      question: "What happens after I create my account?",
      answer:
        "After account verification, complete the Starter offer enrollment and payment authorization. Trial activation is confirmed after payment authorization and eligibility checks. Our team will guide you through getting your WordPress site online."
    },
    {
      question: "Are there surprise renewal price hikes after year one?",
      answer:
        "No. Unlike big-box hosting companies that triple prices at renewal, the rate you lock in today is your standard renewal rate."
    },
    {
      question: "Do I still own my domain name and website files?",
      answer:
        "100%. You keep full ownership of your domain registrar account, your WordPress content, and your database. You can request a full backup archive or move away at any time with zero lock-in fees."
    },
    {
      question: "What happens if something breaks on my WordPress site?",
      answer:
        "If it is a server, SSL, or backup issue, we fix it immediately under all plans. If a third-party plugin or custom theme edit breaks your layout, we can restore yesterday's off-site backup for free or quote a small one-time fix (minor updates are included on Managed Care)."
    },
    {
      question: "What is your refund policy?",
      answer:
        "The 30-day money-back guarantee remains available on the first paid hosting purchase. For a trial customer, the 30-day period begins on the date the first post-trial payment is successfully collected. The free 14-day trial itself is not a paid period. Contact support to request a refund within the guarantee period; exclusions in the Terms of Service apply."
    }
  ]
};
