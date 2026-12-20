import { cart } from "./cart.js";
import confetti from "canvas-confetti";

export const PAYMENTS_BLOCKED = true;

export const WHATSAPP_PAYMENT_CONFIG = {
  whatsappNumber: "919447123450",
  displayPhone: "+91 94471 23450",
  businessName: "Keerthi Bakery (Pee Kay Group)"
};

export function buildWhatsAppEnquiryUrl() {
  const text = "Hello Keerthi Bakery, I would like to enquire about products while online payments are paused.";
  return `https://wa.me/${WHATSAPP_PAYMENT_CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

function buildWhatsAppOrderMessage({
  orderId,
  customerName,
  phone,
  email,
  address,
  city,
  pincode,
  items,
  subtotal,
  discount,
  couponCode,
  deliveryFee,
  total,
  isCod
}) {
  const itemLines = items.map((i) => {
    const unit = Number(i.unitPrice ?? i.price ?? 0);
    const qty = Number(i.quantity || 1);
    const lineTotal = unit * qty;
    return `• ${i.name} (${i.weight || "Std"}) x ${qty} — ₹${lineTotal.toLocaleString("en-IN")}`;
  }).join("\n");

  const lines = [
    "Hello Keerthi Bakery,",
    "",
    isCod
      ? `I placed Cash on Delivery order *${orderId}* on www.keerthibakery.com.`
      : `I placed order *${orderId}* on www.keerthibakery.com and would like to *pay ₹${Number(total).toLocaleString("en-IN")} via WhatsApp*!`,
    "",
    "*Customer Details:*",
    `• Name: ${customerName}`,
    `• Phone: ${phone}`,
    ...(email ? [`• Email: ${email}`] : []),
    `• Address: ${address ? `${address}, ` : ""}${city}${pincode ? ` - ${pincode}` : ""}`,
    `• Dispatch: India Post Speed Post`,
    "",
    "*Order Items:*",
    itemLines,
    "",
    "*Bill Details:*",
    `• Items Subtotal: ₹${Number(subtotal).toLocaleString("en-IN")}`,
    ...(discount > 0 ? [`• Discount (${couponCode || "Promo"}): -₹${Number(discount).toLocaleString("en-IN")}`] : []),
    `• Delivery Fee: ${deliveryFee === 0 ? "FREE" : `₹${Number(deliveryFee).toLocaleString("en-IN")}`}`,
    `• *Total ${isCod ? "Payable (COD)" : "to Pay via WhatsApp"}:* ₹${Number(total).toLocaleString("en-IN")}`,
    `• *Payment Method:* ${isCod ? "Cash on Delivery (COD)" : "WhatsApp Pay"}`,
    ...(!isCod ? ["", `Please accept/confirm my WhatsApp payment of *₹${Number(total).toLocaleString("en-IN")}* for Order *${orderId}*.`] : [])
  ];

  return lines.join("\n");
}

function buildWhatsAppUrl(orderData) {
  const text = buildWhatsAppOrderMessage(orderData);
  return `https://wa.me/${WHATSAPP_PAYMENT_CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

export function initCheckoutModal(showToast) {
  const modal = document.getElementById("checkout-modal");
  if (!modal) return;

  const modalContent = modal.querySelector(".checkout-modal-content");
  const closeBtn = modal.querySelector(".checkout-modal-close");
  const backdrop = modal.querySelector(".checkout-modal-backdrop");

  function openCheckout() {
    const summary = cart.getSummary();
    if (PAYMENTS_BLOCKED) {
      renderCheckoutBlocked(summary);
      modal.classList.add("active");
      document.body.classList.add("modal-open");
      return;
    }
    if (summary.items.length === 0) {
      showToast("Your cart is empty! Add delicious snacks and bakery items first.");
      return;
    }
    renderCheckoutSteps();
    modal.classList.add("active");
    document.body.classList.add("modal-open");
  }

  function renderCheckoutBlocked(summary) {
    const waEnquiryUrl = buildWhatsAppEnquiryUrl();
    const hasItems = summary.items && summary.items.length > 0;

    modalContent.innerHTML = `
      <div class="checkout-layout">
        <!-- Left: Payments Temporarily Paused Notice -->
        <div class="checkout-form-col">
          <div class="checkout-brand-header">
            <img src="/images/keerthi_logo_clean_hq.webp" onerror="this.onerror=null;this.src='/images/keerthi_logo_clean_hq.png'" alt="Keerthi Bakery - Pee Kay Group" class="checkout-logo">
            <div class="checkout-badge" style="background:#fef3c7; color:#92400e; border:1px solid rgba(217,119,6,0.35);">Payments Paused</div>
          </div>

          <div class="checkout-section" style="background:#fffbeb; border:1.5px solid rgba(217,119,6,0.35); border-left:4px solid #d97706; border-radius:14px; padding:20px 22px; margin-bottom:18px;">
            <div style="display:flex; align-items:flex-start; gap:12px;">
              <div style="width:40px; height:40px; border-radius:10px; background:rgba(217,119,6,0.14); color:#b45309; display:flex; align-items:center; justify-content:center; font-size:1.25rem; flex-shrink:0;">🔒</div>
              <div>
                <h3 style="margin:0 0 6px 0; font-size:1.12rem; font-weight:800; color:#78350f;">Online payments are temporarily paused</h3>
                <p style="margin:0; font-size:0.9rem; line-height:1.55; color:#92400e;">
                  Online payments and Cash on Delivery (COD) checkout are currently blocked for now. You can keep browsing all products freely or contact us directly on WhatsApp for assistance.
                </p>
              </div>
            </div>
          </div>

          <div class="checkout-section" style="opacity:0.72;">
            <h3 class="section-title">
              <span class="step-num">🔒</span>
              <span>Unavailable Payment Methods</span>
            </h3>
            <div class="payment-options-grid" aria-disabled="true" style="pointer-events:none;">
              <div class="payment-option" style="background:#f8fafc; cursor:not-allowed;">
                <div class="payment-meta">
                  <div class="payment-name">💬 Pay via WhatsApp (${WHATSAPP_PAYMENT_CONFIG.displayPhone})</div>
                  <div class="payment-desc">Temporarily paused</div>
                </div>
                <span class="pay-tag" style="background:#fee2e2; color:#991b1b; font-weight:800;">Blocked</span>
              </div>
              <div class="payment-option" style="background:#f8fafc; cursor:not-allowed;">
                <div class="payment-meta">
                  <div class="payment-name">💵 Cash on Delivery (COD)</div>
                  <div class="payment-desc">Temporarily paused</div>
                </div>
                <span class="pay-tag" style="background:#fee2e2; color:#991b1b; font-weight:800;">Blocked</span>
              </div>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:12px; margin-top:18px;">
            <a href="${waEnquiryUrl}"
               target="_blank"
               rel="noopener"
               style="flex:1 1 240px; display:inline-flex; align-items:center; justify-content:center; gap:8px; background:#16a34a; color:#ffffff; font-weight:800; font-size:0.94rem; padding:13px 20px; border-radius:10px; text-decoration:none; box-shadow:0 6px 18px rgba(22,163,74,0.3);">
              <span>💬 Contact WhatsApp (${WHATSAPP_PAYMENT_CONFIG.displayPhone})</span>
            </a>
            <button type="button" id="checkout-blocked-close-btn" style="flex:0 1 auto; background:#ffffff; color:#8d191d; border:1.5px solid #8d191d; font-weight:800; font-size:0.9rem; padding:13px 20px; border-radius:10px; cursor:pointer;">
              Continue Browsing
            </button>
          </div>
        </div>

        <!-- Right: Summary Sidebar -->
        <div class="checkout-summary-col">
          ${hasItems ? `
            <h4 class="summary-heading">Saved Bag (${summary.count} item${summary.count === 1 ? '' : 's'})</h4>
            <div class="checkout-summary-items">
              ${summary.items.map(item => `
                <div class="summary-mini-item">
                  <div class="mini-thumb-wrap">
                    <img src="${item.image || '/images/keerthi_pouch_cutout.png'}" alt="${item.name}" class="mini-thumb" onerror="this.src='/images/keerthi_pouch_cutout.png'">
                    <span class="mini-qty">${item.quantity}</span>
                  </div>
                  <div class="mini-info">
                    <div class="mini-title">${item.name}</div>
                    <div class="mini-sub">${item.weight || '500g Pack'} • Pure Coconut Oil 🥥</div>
                  </div>
                  <div class="mini-price">₹${(item.unitPrice * item.quantity).toLocaleString('en-IN')}</div>
                </div>
              `).join('')}
            </div>
            <div class="checkout-bill-card">
              <div class="bill-row">
                <span>Items Subtotal</span>
                <span>₹${summary.subtotal.toLocaleString('en-IN')}</span>
              </div>
              <div class="bill-row bill-grand-total">
                <span>Estimated Total</span>
                <span class="grand-amount">₹${summary.grandTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>
          ` : `
            <h4 class="summary-heading">Store Notice</h4>
          `}

          <div class="bakery-assurance-card">
            <div class="assurance-title">🥥 Keerthi Real Taste, Real Quality Promise</div>
            <p>Need product pricing, bulk gift enquiries, or store pickup details? Message our Kadavathur team directly on WhatsApp at <strong>${WHATSAPP_PAYMENT_CONFIG.displayPhone}</strong>.</p>
          </div>
        </div>
      </div>
    `;

    const continueBtn = modalContent.querySelector("#checkout-blocked-close-btn");
    if (continueBtn) {
      continueBtn.onclick = closeCheckout;
    }
  }

  function closeCheckout() {
    modal.classList.remove("active");
    document.body.classList.remove("modal-open");
  }

  window.addEventListener("checkout:open", openCheckout);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("active")) {
      closeCheckout();
    }
  });
  if (closeBtn) closeBtn.onclick = closeCheckout;
  if (backdrop) backdrop.onclick = closeCheckout;

  function renderCheckoutSteps() {
    if (PAYMENTS_BLOCKED) {
      renderCheckoutBlocked(cart.getSummary());
      return;
    }
    const summary = cart.getSummary();
    const pendingWaOrderId = "KB-WA-" + Math.floor(100000 + Math.random() * 900000);

    modalContent.innerHTML = `
      <div class="checkout-layout">
        <!-- Left: Form -->
        <div class="checkout-form-col">
          <div class="checkout-brand-header">
            <img src="/images/keerthi_logo_clean_hq.png" alt="Keerthi Bakery - Pee Kay Group" class="checkout-logo">
            <div class="checkout-badge">Express Checkout</div>
          </div>

          <form id="checkout-form" class="checkout-form-body">
            <!-- 1. Contact -->
            <div class="checkout-section" id="checkout-contact-section">
              <h3 class="section-title"><span class="step-num">1</span> Contact Information</h3>
              <div class="form-row">
                <div class="form-group half">
                  <label>Full Name *</label>
                  <input type="text" id="cust-name" required class="input-field" placeholder="e.g. Rahul Nambiar" value="">
                </div>
                <div class="form-group half">
                  <label>Mobile Number (For WhatsApp Updates) *</label>
                  <input type="tel" id="cust-phone" required class="input-field" placeholder="e.g. 98470 12345" value="">
                </div>
              </div>
              <div class="form-group">
                <label>Email Address</label>
                <input type="email" id="cust-email" class="input-field" placeholder="name@example.com" value="">
              </div>
            </div>

            <!-- 2. Delivery Address -->
            <div class="checkout-section" id="checkout-address-section">
              <h3 class="section-title"><span class="step-num">2</span> Delivery Address</h3>
              <div class="form-group">
                <label>Delivery Address / House / Flat / Street *</label>
                <textarea id="cust-address" required class="input-field textarea" rows="2" placeholder="House/Flat name, Street, Landmark..."></textarea>
              </div>
              <div class="form-row">
                <div class="form-group half">
                  <label>City / Region *</label>
                  <select id="cust-city" class="input-field select">
                    <option value="Calicut (Kozhikode)" ${summary.deliveryCity.includes("Calicut") ? 'selected' : ''}>Calicut (Kozhikode)</option>
                    <option value="Kannur" ${summary.deliveryCity.includes("Kannur") ? 'selected' : ''}>Kannur</option>
                    <option value="Thalassery" ${summary.deliveryCity.includes("Thalassery") ? 'selected' : ''}>Thalassery</option>
                    <option value="Vadakara">Vadakara</option>
                    <option value="Malappuram">Malappuram</option>
                    <option value="Kochi">Kochi</option>
                    <option value="Pan-India (Other Cities)">Pan-India (Other Cities)</option>
                  </select>
                </div>
                <div class="form-group half">
                  <label>Pincode *</label>
                  <input type="text" id="cust-pincode" required class="input-field" value="${summary.deliveryPincode}" maxlength="6">
                </div>
              </div>
              <div class="checkout-perks-strip" style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px;">
                <span style="background: #fbf8f2; padding: 5px 10px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; color: #6b1d28; border: 1px solid rgba(141, 25, 29, 0.15);">
                  📮 ${summary.deliverySlot.time || 'India Post Speed Post (24-48 Hours)'}
                </span>
                <span style="background: #fbf8f2; padding: 5px 10px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; color: #166534; border: 1px solid rgba(22, 101, 52, 0.2);">
                  🥥 Aroma-Lock Fresh Pouch (FREE)
                </span>
              </div>
            </div>

            <!-- 3. Payment Method -->
            <div class="checkout-section payment-section-locked" id="checkout-payment-section">
              <h3 class="section-title">
                <span class="step-num">3</span>
                <span>Select Payment Method</span>
                <span class="payment-lock-pill" id="payment-lock-pill">🔒 Locked</span>
              </h3>

              <div class="payment-lock-banner" id="payment-lock-banner">
                <span>🔒 Complete <strong>Contact Information</strong> &amp; <strong>Delivery Address</strong> above to unlock payment.</span>
                <div class="payment-missing-list" id="payment-missing-list"></div>
              </div>

              <div class="payment-options-grid" id="payment-options-wrapper" aria-disabled="true">
                <label class="payment-option selected">
                  <input type="radio" name="payment_method" value="whatsapp" checked disabled>
                  <div class="payment-meta">
                    <div class="payment-name">💬 Pay via WhatsApp (${WHATSAPP_PAYMENT_CONFIG.displayPhone})</div>
                    <div class="payment-desc">Send all order details to our WhatsApp account &amp; pay ₹${summary.grandTotal.toLocaleString('en-IN')} directly on WhatsApp</div>
                  </div>
                  <span class="pay-tag" style="background:#dcfce7; color:#166534; font-weight:800;">Recommended</span>
                </label>

                <!-- Clean WhatsApp Pay Info Panel -->
                <div class="sbi-upi-panel active" id="whatsapp-pay-panel">
                  <div class="sbi-merchant-header">
                    <div class="sbi-merchant-badges">
                      <span class="sbi-brand-chip">WhatsApp Pay &amp; Order</span>
                      <span class="sbi-bharatqr-chip">${WHATSAPP_PAYMENT_CONFIG.displayPhone}</span>
                    </div>
                    <span class="sbi-verified-chip">✓ Official Account</span>
                  </div>

                  <div class="sbi-amount-banner">
                    <div>
                      <span>Amount to Pay on WhatsApp:</span>
                      <div class="sbi-order-ref-sub">Order Ref: <code>${pendingWaOrderId}</code></div>
                    </div>
                    <strong>₹${summary.grandTotal.toLocaleString('en-IN')}</strong>
                  </div>

                  <div class="sbi-step-note">
                    <span class="sbi-step-icon">💬</span>
                    <div>
                      Tap <strong>"Send Order &amp; Pay on WhatsApp"</strong> below — your full item list, delivery address, and <strong>₹${summary.grandTotal.toLocaleString('en-IN')}</strong> bill will open in our WhatsApp chat (<strong>${WHATSAPP_PAYMENT_CONFIG.displayPhone}</strong>) so you can complete payment directly there.
                    </div>
                  </div>
                </div>

                <label class="payment-option" id="cod-payment-option">
                  <input type="radio" name="payment_method" value="cod" disabled>
                  <div class="payment-meta">
                    <div class="payment-name">💵 Cash on Delivery (COD)</div>
                    <div class="payment-desc">Pay upon receiving fresh snacks at your doorstep</div>
                  </div>
                </label>
              </div>
            </div>

            <!-- 4. Bill Details Section -->
            <div class="checkout-section checkout-bill-details-section">
              <h3 class="section-title"><span class="step-num">4</span> Bill Details</h3>
              <div class="checkout-form-bill-card" style="background: #fbf8f2; border: 1px solid rgba(141, 25, 29, 0.15); border-radius: 12px; padding: 14px 16px;">
                <div class="bill-row" style="display:flex; justify-content:space-between; font-size:0.88rem; color:#4a3b30; margin-bottom:6px;">
                  <span>Items Subtotal (${summary.count} item${summary.count === 1 ? '' : 's'})</span>
                  <span style="font-weight:700;">₹${summary.subtotal.toLocaleString('en-IN')}</span>
                </div>
                ${summary.discount > 0 ? `
                  <div class="bill-row" style="display:flex; justify-content:space-between; font-size:0.88rem; color:#16a34a; font-weight:700; margin-bottom:6px;">
                    <span>Discount (${summary.appliedCoupon?.code})</span>
                    <span>-₹${summary.discount.toLocaleString('en-IN')}</span>
                  </div>
                ` : ''}
                <div class="bill-row" style="display:flex; justify-content:space-between; font-size:0.88rem; color:#4a3b30; margin-bottom:6px;">
                  <span>Delivery Fee (India Post Speed Post)</span>
                  <span style="color:#166534; font-weight:700;">${summary.deliveryFee === 0 ? 'FREE' : `₹${summary.deliveryFee}`}</span>
                </div>
                <div class="bill-row" style="display:flex; justify-content:space-between; font-size:1.1rem; font-weight:900; color:#8d191d; border-top:1px solid rgba(141, 25, 29, 0.2); padding-top:10px; margin-top:8px;">
                  <span>Total Payable</span>
                  <span>₹${summary.grandTotal.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            <button type="submit" id="place-order-btn" class="btn-pay-submit is-locked" disabled style="display:flex !important; align-items:center !important; justify-content:center !important; width:100% !important; background:#94a3b8 !important; color:#ffffff !important; border:1px solid rgba(255,255,255,0.25) !important; padding:15px 22px !important; border-radius:10px !important; font-size:1rem !important; font-weight:800 !important; cursor:not-allowed !important; margin-top:14px !important; box-shadow:none !important;">
              <span class="btn-spinner" style="display:none;"></span>
              <span class="btn-text" style="color:#ffffff !important; font-weight:800 !important; display:inline-block !important;">🔒 Fill Contact &amp; Address to Unlock Payment</span>
            </button>
          </form>
        </div>

        <!-- Right: Order Summary Sidebar -->
        <div class="checkout-summary-col">
          <h4 class="summary-heading">Order Summary (${summary.count} item${summary.count === 1 ? '' : 's'})</h4>

          <div class="checkout-summary-items">
            ${summary.items.map(item => `
              <div class="summary-mini-item">
                <div class="mini-thumb-wrap">
                  <img src="${item.image || '/images/keerthi_pouch_cutout.png'}" alt="${item.name}" class="mini-thumb" onerror="this.src='/images/keerthi_pouch_cutout.png'">
                  <span class="mini-qty">${item.quantity}</span>
                </div>
                <div class="mini-info">
                  <div class="mini-title">${item.name}</div>
                  <div class="mini-sub">${item.weight || '500g Pack'} • Pure Coconut Oil 🥥</div>
                </div>
                <div class="mini-price">₹${(item.unitPrice * item.quantity).toLocaleString('en-IN')}</div>
              </div>
            `).join('')}
          </div>

          <div class="checkout-bill-card">
            <h5 style="font-size:0.92rem; font-weight:800; color:#2c1810; margin:0 0 10px 0; display:flex; align-items:center; gap:6px;">
              <span>📋</span> Bill Details
            </h5>
            <div class="bill-row">
              <span>Subtotal</span>
              <span>₹${summary.subtotal.toLocaleString('en-IN')}</span>
            </div>
            ${summary.discount > 0 ? `
              <div class="bill-row bill-discount">
                <span>Discount (${summary.appliedCoupon?.code})</span>
                <span>-₹${summary.discount.toLocaleString('en-IN')}</span>
              </div>
            ` : ''}
            <div class="bill-row">
              <span>Delivery Fee</span>
              <span>${summary.deliveryFee === 0 ? '<strong style="color:#0f3822">FREE</strong>' : `₹${summary.deliveryFee}`}</span>
            </div>
            <div class="bill-row bill-grand-total">
              <span>Total Payable</span>
              <span class="grand-amount">₹${summary.grandTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div class="bakery-assurance-card">
            <div class="assurance-title">🥥 Keerthi Real Taste, Real Quality Promise</div>
            <p>Every snack pack is prepared in 100% pure cold-pressed coconut oil and sealed immediately for maximum crunch and natural aroma by Pee Kay master bakers.</p>
          </div>
        </div>
      </div>
    `;

    bindCheckoutEvents(pendingWaOrderId);
  }

  function bindCheckoutEvents(pendingWaOrderId) {
    const form = modalContent.querySelector("#checkout-form");
    if (!form) return;

    const nameInput = form.querySelector("#cust-name");
    const phoneInput = form.querySelector("#cust-phone");
    const emailInput = form.querySelector("#cust-email");
    const addressInput = form.querySelector("#cust-address");
    const citySelect = form.querySelector("#cust-city");
    const pincodeInput = form.querySelector("#cust-pincode");

    const paymentSection = modalContent.querySelector("#checkout-payment-section");
    const paymentWrapper = modalContent.querySelector("#payment-options-wrapper");
    const lockPill = modalContent.querySelector("#payment-lock-pill");
    const lockBanner = modalContent.querySelector("#payment-lock-banner");
    const missingListEl = modalContent.querySelector("#payment-missing-list");
    const paymentRadios = form.querySelectorAll("input[name='payment_method']");

    const placeBtn = modalContent.querySelector("#place-order-btn");
    const btnText = placeBtn?.querySelector(".btn-text");
    const btnSpinner = placeBtn?.querySelector(".btn-spinner");
    const waPanel = modalContent.querySelector("#whatsapp-pay-panel");
    const summary = cart.getSummary();

    let selectedMethod = "whatsapp";

    function getSelectedMethod() {
      const selectedRadio = form.querySelector("input[name='payment_method']:checked");
      return selectedRadio ? selectedRadio.value : selectedMethod;
    }

    function getValidationState() {
      const nameVal = (nameInput?.value || "").trim();
      const phoneDigits = (phoneInput?.value || "").replace(/\D/g, "");
      const emailVal = (emailInput?.value || "").trim();
      const addressVal = (addressInput?.value || "").trim();
      const cityVal = (citySelect?.value || "").trim();
      const pincodeVal = (pincodeInput?.value || "").trim();

      const missing = [];
      let firstInvalidInput = null;

      const checks = [
        { ok: nameVal.length >= 2, label: "Full Name", el: nameInput },
        { ok: phoneDigits.length >= 10 && phoneDigits.length <= 12, label: "10-digit Mobile Number", el: phoneInput },
        { ok: !emailVal || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal), label: "Valid Email Address", el: emailInput },
        { ok: addressVal.length >= 5, label: "Delivery Address", el: addressInput },
        { ok: cityVal.length > 0, label: "City / Region", el: citySelect },
        { ok: /^\d{6}$/.test(pincodeVal), label: "6-digit Pincode", el: pincodeInput }
      ];

      checks.forEach((chk) => {
        if (!chk.ok) {
          missing.push(chk.label);
          if (!firstInvalidInput) firstInvalidInput = chk.el;
        }
      });

      return { isValid: missing.length === 0, missing, checks, firstInvalidInput };
    }

    function highlightMissingFields(checks) {
      checks.forEach((chk) => {
        if (!chk.el) return;
        chk.el.classList.toggle("field-invalid", !chk.ok);
      });
    }

    function updatePayButtonState(isUnlocked) {
      const method = getSelectedMethod();
      if (!btnText || !placeBtn) return;

      if (!isUnlocked) {
        placeBtn.disabled = true;
        placeBtn.classList.add("is-locked");
        btnText.textContent = "🔒 Fill Contact & Address to Unlock Payment";
        placeBtn.style.setProperty("background", "#94a3b8", "important");
        placeBtn.style.setProperty("box-shadow", "none", "important");
        placeBtn.style.setProperty("cursor", "not-allowed", "important");
        return;
      }

      placeBtn.disabled = false;
      placeBtn.classList.remove("is-locked");
      placeBtn.style.setProperty("cursor", "pointer", "important");

      if (method === "whatsapp") {
        btnText.textContent = `💬 Send Order & Pay ₹${summary.grandTotal.toLocaleString('en-IN')} on WhatsApp`;
        placeBtn.style.setProperty("background", "linear-gradient(135deg, #16a34a 0%, #15803d 100%)", "important");
        placeBtn.style.setProperty("box-shadow", "0 8px 22px rgba(22, 163, 74, 0.38)", "important");
      } else {
        btnText.textContent = `📦 Confirm Cash on Delivery Order • ₹${summary.grandTotal.toLocaleString('en-IN')}`;
        placeBtn.style.setProperty("background", "linear-gradient(135deg, #8d191d 0%, #631013 100%)", "important");
        placeBtn.style.setProperty("box-shadow", "0 8px 22px rgba(141, 25, 29, 0.45)", "important");
      }
    }

    function syncPaymentPanelVisibility() {
      const isWa = getSelectedMethod() === "whatsapp";
      if (waPanel) {
        waPanel.classList.toggle("active", isWa);
        waPanel.style.display = isWa ? "block" : "none";
      }
    }

    function syncPaymentLockState(showErrors = false) {
      const state = getValidationState();
      const unlocked = state.isValid;

      if (showErrors) {
        highlightMissingFields(state.checks);
      } else {
        state.checks.forEach((chk) => {
          if (chk.ok && chk.el) chk.el.classList.remove("field-invalid");
        });
      }

      if (paymentSection) {
        paymentSection.classList.toggle("payment-section-locked", !unlocked);
        paymentSection.classList.toggle("payment-section-unlocked", unlocked);
      }
      if (paymentWrapper) {
        paymentWrapper.setAttribute("aria-disabled", unlocked ? "false" : "true");
      }
      paymentRadios.forEach((r) => {
        r.disabled = !unlocked;
      });
      if (lockPill) {
        lockPill.textContent = unlocked ? "✓ Ready" : "🔒 Locked";
        lockPill.className = unlocked ? "payment-lock-pill unlocked" : "payment-lock-pill";
      }
      if (lockBanner) {
        lockBanner.style.display = unlocked ? "none" : "block";
      }
      if (missingListEl && !unlocked) {
        missingListEl.textContent = `Required: ${state.missing.join(" • ")}`;
      }

      syncPaymentPanelVisibility();
      updatePayButtonState(unlocked);
      return state;
    }

    [nameInput, phoneInput, emailInput, addressInput, citySelect, pincodeInput].forEach((el) => {
      if (!el) return;
      el.addEventListener("input", () => syncPaymentLockState(false));
      el.addEventListener("change", () => syncPaymentLockState(false));
    });

    if (paymentSection) {
      paymentSection.addEventListener("click", (e) => {
        const state = getValidationState();
        if (!state.isValid) {
          e.preventDefault();
          e.stopPropagation();
          syncPaymentLockState(true);
          if (state.firstInvalidInput) {
            state.firstInvalidInput.scrollIntoView({ behavior: "smooth", block: "center" });
            state.firstInvalidInput.focus();
          }
          if (typeof showToast === "function") {
            showToast(`Please complete ${state.missing[0]} before selecting payment.`);
          }
        }
      });
    }

    // Payment method radio selection styling
    modalContent.querySelectorAll(".payment-option").forEach(opt => {
      opt.addEventListener("click", () => {
        if (!getValidationState().isValid) return;
        modalContent.querySelectorAll(".payment-option").forEach(o => o.classList.remove("selected"));
        opt.classList.add("selected");
        const radio = opt.querySelector("input[type='radio']");
        if (radio) {
          radio.checked = true;
          selectedMethod = radio.value;
          syncPaymentPanelVisibility();
          updatePayButtonState(true);
        }
      });
    });

    syncPaymentLockState(false);

    form.onsubmit = async (e) => {
      e.preventDefault();

      const state = syncPaymentLockState(true);
      if (!state.isValid) {
        if (state.firstInvalidInput) {
          state.firstInvalidInput.scrollIntoView({ behavior: "smooth", block: "center" });
          state.firstInvalidInput.focus();
        }
        if (typeof showToast === "function") {
          showToast(`Please fill: ${state.missing.join(", ")}`);
        }
        return;
      }

      const customerName = nameInput?.value.trim() || "Valued Customer";
      const phone = phoneInput?.value.trim() || "";
      const email = emailInput?.value.trim() || "";
      const address = addressInput?.value.trim() || "";
      const city = citySelect?.value || "Calicut";
      const pincode = pincodeInput?.value.trim() || "673001";
      const paymentMethod = getSelectedMethod();

      if (placeBtn) placeBtn.disabled = true;
      if (btnSpinner) btnSpinner.style.display = "inline-block";

      // Case 1: Pay via WhatsApp (Opens WhatsApp synchronously with complete order details)
      if (paymentMethod === "whatsapp") {
        if (btnText) btnText.textContent = "Opening WhatsApp with Order Details...";

        const orderItems = [...summary.items];
        const grandTotal = summary.grandTotal;
        const couponCode = summary.appliedCoupon?.code || null;
        const waUrl = buildWhatsAppUrl({
          orderId: pendingWaOrderId,
          customerName,
          phone,
          email,
          address,
          city,
          pincode,
          items: orderItems,
          subtotal: summary.subtotal,
          discount: summary.discount,
          couponCode,
          deliveryFee: summary.deliveryFee,
          total: grandTotal,
          isCod: false
        });

        try {
          window.open(waUrl, "_blank", "noopener");
        } catch (err) {}

        cart.clear();
        try {
          confetti({ particleCount: 140, spread: 90, origin: { y: 0.6 } });
        } catch (err) {}

        renderOrderSuccess(pendingWaOrderId, customerName, phone, city, grandTotal, orderItems, {
          method: "WhatsApp Pay",
          email,
          address,
          pincode,
          subtotal: summary.subtotal,
          deliveryFee: summary.deliveryFee,
          discount: summary.discount,
          couponCode,
          waUrl
        });
        return;
      }

      // Case 2: Cash on Delivery (COD)
      if (btnText) btnText.textContent = "Placing Cash on Delivery Order...";

      setTimeout(() => {
        const orderId = "KB-COD-" + Math.floor(100000 + Math.random() * 900000);
        const orderItems = [...summary.items];
        const grandTotal = summary.grandTotal;
        const couponCode = summary.appliedCoupon?.code || null;
        const waUrl = buildWhatsAppUrl({
          orderId,
          customerName,
          phone,
          email,
          address,
          city,
          pincode,
          items: orderItems,
          subtotal: summary.subtotal,
          discount: summary.discount,
          couponCode,
          deliveryFee: summary.deliveryFee,
          total: grandTotal,
          isCod: true
        });
        cart.clear();
        try {
          confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
        } catch (err) {}
        renderOrderSuccess(orderId, customerName, phone, city, grandTotal, orderItems, {
          method: "Cash on Delivery (COD)",
          email,
          address,
          pincode,
          subtotal: summary.subtotal,
          deliveryFee: summary.deliveryFee,
          discount: summary.discount,
          couponCode,
          waUrl
        });
      }, 550);
    };
  }

  function renderOrderSuccess(orderId, customerName, phone, city, total, items, paymentInfo = {}) {
    if (PAYMENTS_BLOCKED) return;
    const isCod = paymentInfo.method && paymentInfo.method.includes("COD");
    const subtotalAmount = paymentInfo.subtotal ?? (total - (paymentInfo.deliveryFee || 0));
    const deliveryFeeAmount = paymentInfo.deliveryFee || 0;
    const waUrl = paymentInfo.waUrl || buildWhatsAppUrl({
      orderId,
      customerName,
      phone,
      email: paymentInfo.email || "",
      address: paymentInfo.address || "",
      city,
      pincode: paymentInfo.pincode || "",
      items,
      subtotal: subtotalAmount,
      discount: paymentInfo.discount || 0,
      couponCode: paymentInfo.couponCode || null,
      deliveryFee: deliveryFeeAmount,
      total,
      isCod
    });

    // Persist new order into live Admin Dashboard via serverless API
    try {
      fetch("/api/orders", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: orderId,
          customerName,
          phone,
          email: paymentInfo.email || "",
          address: paymentInfo.address || "",
          city,
          pincode: paymentInfo.pincode || "",
          items,
          total,
          subtotal: subtotalAmount,
          deliveryFee: deliveryFeeAmount,
          couponCode: paymentInfo.couponCode || null,
          declaredPaidAmount: 0,
          paymentMethod: paymentInfo.method || (isCod ? "Cash on Delivery (COD)" : "WhatsApp Pay"),
          paymentId: null
        })
      }).catch(e => console.warn("Orders API sync warning:", e));
    } catch (e) {}

    modalContent.innerHTML = `
      <div class="order-success-card">
        <div class="success-icon-wrap">
          <span class="success-checkmark">✓</span>
        </div>
        <div class="success-tag">Order Sent • Keerthi Bakery Kadavathur</div>
        <h2>Thank You, ${customerName}!</h2>
        <p class="success-subtitle">
          ${isCod
            ? `Your Cash on Delivery order has been placed and queued for packing at our Kadavathur facility for dispatch via <strong>India Post Speed Post</strong> to <strong>${city}</strong>.`
            : `Your order details are ready for WhatsApp! If WhatsApp didn't open automatically, tap the green button below to send your order details and complete your <strong>₹${total.toLocaleString('en-IN')}</strong> payment on WhatsApp (<strong>${WHATSAPP_PAYMENT_CONFIG.displayPhone}</strong>).`}
        </p>

        <div class="order-id-pill" style="display: flex; flex-direction: column; gap: 4px; align-items: center;">
          <div>
            <span>Order Reference:</span>
            <strong>${orderId}</strong>
          </div>
          ${!isCod ? `
            <div style="font-size: 12px; color: #166534; font-weight: 700;">
              💬 Pay via WhatsApp • ${WHATSAPP_PAYMENT_CONFIG.displayPhone}
            </div>
          ` : `
            <div style="font-size: 11px; color: #b45309; font-weight: 600;">
              💵 Cash on Delivery: Pay ₹${total.toLocaleString('en-IN')} upon delivery
            </div>
          `}
        </div>

        <div class="order-timeline">
          <div class="timeline-step done">
            <span class="timeline-dot">✓</span>
            <span class="timeline-text">Order Placed</span>
          </div>
          <div class="timeline-step active">
            <span class="timeline-dot">${isCod ? '🔥' : '💬'}</span>
            <span class="timeline-text">${isCod ? 'Aroma-Seal Packing' : 'WhatsApp Payment'}</span>
          </div>
          <div class="timeline-step">
            <span class="timeline-dot">📮</span>
            <span class="timeline-text">Speed Post Dispatch</span>
          </div>
          <div class="timeline-step">
            <span class="timeline-dot">🎉</span>
            <span class="timeline-text">Delivered Fresh</span>
          </div>
        </div>

        <div class="success-items-box">
          <h4>Items in Order:</h4>
          <ul>
            ${items.map(i => `<li>${i.name} (${i.weight || 'Std'}) x ${i.quantity} — ₹${((i.unitPrice ?? i.price ?? 0) * (i.quantity || 1)).toLocaleString('en-IN')}</li>`).join('')}
          </ul>
        </div>

        <!-- Bill Details Summary -->
        <div class="success-bill-box" style="background: #ffffff; border: 1px dashed rgba(141, 25, 29, 0.25); border-radius: 12px; padding: 14px 18px; margin: 14px 0; text-align: left;">
          <h4 style="font-size: 0.88rem; font-weight: 800; color: #8d191d; margin: 0 0 10px 0; display:flex; align-items:center; gap:6px;">
            <span>📋</span> Bill Details
          </h4>
          <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:#475569; margin-bottom:6px;">
            <span>Items Subtotal (${items.length} snack${items.length === 1 ? '' : 's'})</span>
            <span style="font-weight:600;">₹${subtotalAmount.toLocaleString('en-IN')}</span>
          </div>
          ${paymentInfo.discount > 0 ? `
            <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:#16a34a; font-weight:700; margin-bottom:6px;">
              <span>Discount (${paymentInfo.couponCode || 'Promo'})</span>
              <span>-₹${paymentInfo.discount.toLocaleString('en-IN')}</span>
            </div>
          ` : ''}
          <div style="display:flex; justify-content:space-between; font-size:0.85rem; color:#475569; margin-bottom:6px;">
            <span>Delivery (India Post Speed Post)</span>
            <span style="color:#166534; font-weight:700;">${deliveryFeeAmount === 0 ? 'FREE' : `₹${deliveryFeeAmount}`}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:1rem; font-weight:900; color:#8d191d; padding-top:8px; border-top:1px solid rgba(141, 25, 29, 0.15); margin-top:4px;">
            <span>Total ${isCod ? 'Payable (COD)' : 'to Pay via WhatsApp'}</span>
            <span>₹${total.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div class="success-actions">
          <a href="${waUrl}" 
             target="_blank" class="btn-whatsapp-order" style="background:#25d366 !important; color:#ffffff !important; padding:12px 22px !important; border-radius:10px !important; font-weight:800 !important; font-size:0.92rem !important; text-decoration:none !important; display:inline-flex !important; align-items:center !important; justify-content:center !important; gap:8px !important; box-shadow:0 6px 18px rgba(37,211,102,0.4) !important; border:none !important;">
            <span style="font-size: 1.1rem; line-height: 1;">💬</span> <span style="color:#ffffff !important; font-weight:800 !important;">${isCod ? 'Track Order on WhatsApp' : 'Open WhatsApp & Pay Order'}</span>
          </a>
          <button type="button" class="btn-order-done" id="success-done-btn" style="background:#ffffff !important; border:1.5px solid #8d191d !important; color:#8d191d !important; padding:12px 22px !important; border-radius:10px !important; font-weight:800 !important; font-size:0.92rem !important; cursor:pointer !important; display:inline-flex !important; align-items:center !important; justify-content:center !important;">
            Continue Shopping
          </button>
        </div>

        <div class="success-contact-note">
          Need immediate support? Call Keerthi Bakery Helpdesk: <strong>+91 94471 23450</strong> (8 AM - 10:30 PM)
        </div>
      </div>
    `;

    const doneBtn = modalContent.querySelector("#success-done-btn");
    if (doneBtn) {
      doneBtn.onclick = () => {
        closeCheckout();
      };
    }
  }
}
