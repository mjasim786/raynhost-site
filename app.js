(function () {
  "use strict";

  const config = window.SITE_CONFIG;
  if (!config) return;

  let currentBilling = "annual";

  const checkIcon =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const chevronIcon =
    '<svg class="faq-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(amount) {
    return `${config.currency.symbol}${amount}`;
  }

  function getAnnualTotal(plan) {
    const monthsCharged = Math.max(1, 12 - (config.currency.annualDiscountMonthsFree || 0));
    return plan.monthlyPrice * monthsCharged;
  }

  function getDisplayMonthlyEquivalent(plan) {
    if (currentBilling === "monthly") return plan.monthlyPrice;
    const annual = getAnnualTotal(plan);
    return (annual / 12).toFixed(2).replace(/\.00$/, "");
  }

  function hydrateBrandText() {
    document.querySelectorAll("[data-brand-name]").forEach((el) => {
      el.textContent = config.brand.name;
    });

    document.querySelectorAll("[data-brand-tagline]").forEach((el) => {
      el.textContent = config.brand.tagline;
    });

    document.querySelectorAll("[data-region-note]").forEach((el) => {
      el.textContent = config.brand.regionNote;
    });

    document.querySelectorAll("[data-onboarding-window]").forEach((el) => {
      el.textContent = config.brand.onboardingWindow;
    });

    document.querySelectorAll("[data-annual-badge]").forEach((el) => {
      el.textContent = config.currency.annualBadgeText;
    });

    document.querySelectorAll("[data-copyright-year]").forEach((el) => {
      el.textContent = String(config.brand.copyrightYear);
    });

    document.querySelectorAll("[data-support-email-link]").forEach((el) => {
      el.textContent = config.brand.supportEmail;
      el.setAttribute("href", `mailto:${config.brand.supportEmail}`);
    });

    const mark = document.querySelector(".brand-mark");
    if (mark && !mark.querySelector("img, svg") && (config.brand.initials || config.brand.shortName)) {
      const letters =
        config.brand.initials ||
        config.brand.shortName
          .split(/\s+/)
          .map((w) => w[0])
          .join("")
          .slice(0, 2)
          .toUpperCase();
      if (letters) mark.textContent = letters;
    }

    if (document.title.includes("RaynHost") && config.brand.name !== "RaynHost") {
      document.title = document.title.replace("RaynHost", config.brand.name);
    }
  }

  function renderPricing() {
    const grid = document.getElementById("pricingGrid");
    if (!grid) return;

    grid.innerHTML = config.plans
      .map((plan) => {
        const displayPrice = getDisplayMonthlyEquivalent(plan);
        const annualTotal = getAnnualTotal(plan);
        const billingNote =
          currentBilling === "annual"
            ? `Billed ${formatMoney(annualTotal)}/year (regularly ${formatMoney(plan.monthlyPrice * 12)}/yr)`
            : `Billed ${formatMoney(plan.monthlyPrice)} month-to-month`;

        const specsHtml = plan.specs
          .map((spec) => `<li>${checkIcon}<span>${escapeHtml(spec)}</span></li>`)
          .join("");

        return `
          <article class="plan-card ${plan.featured ? "featured" : ""}">
            ${plan.badge ? `<span class="plan-badge">${escapeHtml(plan.badge)}</span>` : ""}
            <h3 class="plan-name">${escapeHtml(plan.name)}</h3>
            <p class="plan-desc">${escapeHtml(plan.description)}</p>
            <div class="plan-price-row">
              <span class="plan-price">${formatMoney(displayPrice)}</span>
              <span class="plan-period">/month</span>
            </div>
            <div class="plan-billing-note">${escapeHtml(billingNote)}</div>
            <ul class="plan-specs">${specsHtml}</ul>
            <a href="/register.html" class="btn ${plan.id === "starter" ? "btn-primary" : "btn-secondary"} btn-full">
              ${plan.id === "starter" ? "Claim First-25 Free Trial" : "Create Account"}
            </a>
            <div class="plan-foot-note">${escapeHtml(plan.exclusionsNote)}</div>
          </article>
        `;
      })
      .join("");
  }

  function renderFaq() {
    const list = document.getElementById("faqList");
    if (!list) return;

    list.innerHTML = config.faqs
      .map(
        (item, idx) => `
        <div class="faq-item">
          <button type="button" class="faq-question" aria-expanded="false" aria-controls="faq-ans-${idx}">
            <span>${escapeHtml(item.question)}</span>
            ${chevronIcon}
          </button>
          <div class="faq-answer" id="faq-ans-${idx}" hidden>
            ${escapeHtml(item.answer)}
          </div>
        </div>
      `
      )
      .join("");

    list.addEventListener("click", (event) => {
      const btn = event.target.closest(".faq-question");
      if (!btn) return;
      const expanded = btn.getAttribute("aria-expanded") === "true";
      const panel = document.getElementById(btn.getAttribute("aria-controls"));
      btn.setAttribute("aria-expanded", String(!expanded));
      if (panel) panel.hidden = expanded;
    });
  }

  function setupBillingToggle() {
    const buttons = document.querySelectorAll(".toggle-btn[data-billing]");
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        currentBilling = btn.getAttribute("data-billing");
        buttons.forEach((b) => b.classList.toggle("active", b === btn));
        renderPricing();
      });
    });
  }

  function setupMobileMenu() {
    const btn = document.getElementById("mobileMenuBtn");
    const nav = document.getElementById("primaryNav");
    if (!btn || !nav) return;

    btn.addEventListener("click", () => {
      const isOpen = nav.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(isOpen));
    });

    nav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
      });
    });
  }

  function setupArticleFilters() {
    const filterBar = document.getElementById("articlesFilterBar");
    const grid = document.getElementById("articlesHubGrid");
    if (!filterBar || !grid) return;

    const pills = filterBar.querySelectorAll(".filter-pill[data-filter]");
    const cards = grid.querySelectorAll(".article-card[data-category]");

    pills.forEach((pill) => {
      pill.addEventListener("click", () => {
        const filter = pill.getAttribute("data-filter");
        pills.forEach((p) => {
          const isActive = p === pill;
          p.classList.toggle("active", isActive);
          p.setAttribute("aria-pressed", String(isActive));
        });

        cards.forEach((card) => {
          const matches = filter === "all" || card.getAttribute("data-category") === filter;
          card.hidden = !matches;
        });
      });
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    hydrateBrandText();
    renderPricing();
    renderFaq();
    setupBillingToggle();
    setupMobileMenu();
    setupArticleFilters();
  });
})();
