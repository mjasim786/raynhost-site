(function () {
  "use strict";

  const config = window.SITE_CONFIG;
  if (!config) return;

  let currentBilling = "annual";
  let lastFocusedTrigger = null;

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
            <button type="button" class="btn ${plan.featured ? "btn-primary" : "btn-secondary"} btn-full" data-open-order="${escapeHtml(plan.id)}">
              ${escapeHtml(plan.ctaLabel)}
            </button>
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

  function populateOrderSelect() {
    const select = document.getElementById("orderPlan");
    if (!select) return;
    select.innerHTML = config.plans
      .map((plan) => {
        const annualTotal = getAnnualTotal(plan);
        return `<option value="${escapeHtml(plan.id)}">${escapeHtml(plan.name)} (${formatMoney(plan.monthlyPrice)}/mo or ${formatMoney(annualTotal)}/yr)</option>`;
      })
      .join("");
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

  function openModal(planId, triggerEl) {
    const modal = document.getElementById("orderModal");
    if (!modal) return;
    lastFocusedTrigger = triggerEl || document.activeElement;

    const planSelect = document.getElementById("orderPlan");
    const billingSelect = document.getElementById("orderBilling");
    const resultBox = document.getElementById("orderResult");

    if (planSelect && planId) {
      const exists = Array.from(planSelect.options).some((opt) => opt.value === planId);
      if (exists) planSelect.value = planId;
    }
    if (billingSelect) billingSelect.value = currentBilling;
    if (resultBox) resultBox.hidden = true;

    modal.hidden = false;
    document.body.style.overflow = "hidden";
    const firstInput = document.getElementById("customerName");
    if (firstInput) firstInput.focus();
  }

  function closeModal() {
    const modal = document.getElementById("orderModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === "function") {
      lastFocusedTrigger.focus();
    }
  }

  function setupOrderModal() {
    const modal = document.getElementById("orderModal");
    const closeBtn = document.getElementById("closeOrderModal");
    const form = document.getElementById("orderForm");
    if (!modal || !form) return;

    document.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-open-order]");
      if (!trigger) return;
      openModal(trigger.getAttribute("data-open-order"), trigger);
    });

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modal.hidden) closeModal();
    });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const planId = document.getElementById("orderPlan").value;
      const billing = document.getElementById("orderBilling").value;
      const name = document.getElementById("customerName").value.trim();
      const email = document.getElementById("customerEmail").value.trim();
      const domain = document.getElementById("customerDomain").value.trim() || "New domain / not provided yet";
      const migration = document.getElementById("needsMigration").value === "yes" ? "Yes" : "No";
      const notes = document.getElementById("orderNotes").value.trim() || "None";

      const plan = config.plans.find((p) => p.id === planId) || config.plans[0];
      const totalLabel =
        billing === "annual"
          ? `${formatMoney(getAnnualTotal(plan))}/year`
          : `${formatMoney(plan.monthlyPrice)}/month`;

      const summary = [
        `Hosting Reservation — ${config.brand.name}`,
        `Plan: ${plan.name} (${billing} — ${totalLabel})`,
        `Name: ${name}`,
        `Email: ${email}`,
        `Domain: ${domain}`,
        `WordPress Migration Needed: ${migration}`,
        `Notes: ${notes}`
      ].join("\n");

      const mode = config.orderHandler && config.orderHandler.mode ? config.orderHandler.mode : "mailto";

      if (mode === "payment_link") {
        const link = billing === "annual" ? plan.paymentLinkAnnual : plan.paymentLinkMonthly;
        if (link) {
          window.location.href = link;
          return;
        }
      }

      if (mode === "form_endpoint" && config.orderHandler.formEndpoint) {
        const submitBtn = document.getElementById("submitOrderBtn");
        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting...";
        try {
          const resp = await fetch(config.orderHandler.formEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ plan: plan.name, billing, totalLabel, name, email, domain, migration, notes })
          });
          if (!resp.ok) throw new Error("Request failed");
          showOrderResult(
            "Reservation received!",
            `Thank you, ${name}. We received your request and will reply within ${config.brand.onboardingWindow} with onboarding steps.`,
            summary,
            false
          );
          form.reset();
          return;
        } catch (_err) {
          // Fall through to mailto/copy fallback if endpoint fails
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Continue Reservation";
        }
      }

      const subject = encodeURIComponent(`Hosting Reservation: ${plan.name} (${billing}) - ${domain}`);
      const body = encodeURIComponent(summary);
      const mailtoHref = `mailto:${config.brand.salesEmail}?subject=${subject}&body=${body}`;
      showOrderResult(
        "Reservation summary ready",
        `Send this reservation to ${config.brand.salesEmail} using your email app or copy it below. We reply within ${config.brand.onboardingWindow}.`,
        summary,
        mailtoHref
      );
    });
  }

  function showOrderResult(title, message, summary, mailtoHref) {
    const box = document.getElementById("orderResult");
    const titleEl = document.getElementById("orderResultTitle");
    const msgEl = document.getElementById("orderResultMsg");
    const preEl = document.getElementById("orderSummaryText");
    const mailtoLink = document.getElementById("mailtoFallbackLink");
    const copyBtn = document.getElementById("copyOrderBtn");

    if (!box) return;
    titleEl.textContent = title;
    msgEl.textContent = message;
    preEl.textContent = summary;

    if (mailtoHref) {
      mailtoLink.href = mailtoHref;
      mailtoLink.hidden = false;
    } else {
      mailtoLink.hidden = true;
    }

    copyBtn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(summary);
        copyBtn.textContent = "Copied!";
        setTimeout(() => {
          copyBtn.textContent = "Copy Summary";
        }, 1800);
      } catch (_err) {
        copyBtn.textContent = "Select & Copy Above";
      }
    };

    box.hidden = false;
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
    populateOrderSelect();
    setupBillingToggle();
    setupMobileMenu();
    setupOrderModal();
    setupArticleFilters();
  });
})();
