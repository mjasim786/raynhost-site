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

  currency: {
    symbol: "$",
    code: "USD",
    annualDiscountMonthsFree: 2,
    annualBadgeText: "Save 2 months free"
  },

  plans: [
    {
      id: "starter",
      name: "Starter Local",
      badge: "",
      description: "Ideal for a single local business brochure site, portfolio, or landing page.",
      monthlyPrice: 9,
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
      monthlyPrice: 19,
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
      monthlyPrice: 39,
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
      question: "How do I activate my 14-day free WordPress hosting trial?",
      answer:
        "Create your RaynHost account, then email support@raynhost.com from your registered email address. Our team will confirm your trial setup and help you get started. You can test your WordPress hosting for 14 days before deciding whether to choose a paid plan."
    },
    {
      question: "Why don't you include email accounts on the hosting server?",
      answer:
        "Shared hosting email servers frequently suffer from spam blacklists caused by neighboring accounts. By keeping your website strictly on fast web-only servers and connecting dedicated email (like Zoho Mail, Google Workspace, or Microsoft 365), your business invoices and customer replies actually land in the inbox—and your website stays faster."
    },
    {
      question: "What happens after I create my account?",
      answer:
        "After you create your account, email support@raynhost.com from your registered email address. Our team will confirm your 14-day trial setup and guide you through getting your WordPress site online. Tell us if you need help migrating an existing site."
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
        "Paid hosting plans include a straightforward 30-day money-back guarantee on hosting fees. The free 14-day trial is separate and takes place before you choose a paid plan. If you're not satisfied within the paid-plan refund period, email us to request a refund."
    }
  ]
};
