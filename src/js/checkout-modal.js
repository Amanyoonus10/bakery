import { cart } from "./cart.js";
import confetti from "canvas-confetti";

export const SBI_MERCHANT_PAYMENT = {
  upiId: "sbibhim.022211900923359-ym674480@sbipay",
  payeeName: "REAL KEERTHI BAKERY",
  outletLabel: "REAL KEERTHI BAKERY - Outlet1",
  mid: "022211900923359",
  tid: "YM674480",
  mcc: "5462",
  location: "673506, Kozhikode, Kerala - 673506",
  qrImage: "/images/sbi_upi_qr.png",
  qrCardImage: "/images/sbi_yono_merchant_card.jpg",
  whatsappNumber: "919447123450"
};

function buildUpiDeepLink(amount, orderRefNote = "Keerthi Bakery Order") {
  const params = new URLSearchParams({
    pa: SBI_MERCHANT_PAYMENT.upiId,
    pn: SBI_MERCHANT_PAYMENT.payeeName,
    mc: SBI_MERCHANT_PAYMENT.mcc,
    am: Number(amount).toFixed(2),
    cu: "INR",
    tn: orderRefNote
  });
  return `upi://pay?${params.toString()}`;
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
  paymentMethod,
  paymentId,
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
      ? `I just placed Cash on Delivery order *${orderId}* on www.keerthibakery.com!`
      : `I just paid *₹${Number(total).toLocaleString("en-IN")}* via *SBI UPI / BharatQR* and placed order *${orderId}* on www.keerthibakery.com!`,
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
    `• *Total ${isCod ? "Payable (COD)" : "Paid"}:* ₹${Number(total).toLocaleString("en-IN")}`,
    `• *Payment:* ${paymentMethod}${paymentId ? ` (UTR / Txn ID: ${paymentId})` : ""}`
  ];

  return lines.join("\n");
}

function buildWhatsAppUrl(orderData) {
  const text = buildWhatsAppOrderMessage(orderData);
  return `https://wa.me/${SBI_MERCHANT_PAYMENT.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

export function initCheckoutModal(showToast) {
  const modal = document.getElementById("checkout-modal");
  if (!modal) return;

  const modalContent = modal.querySelector(".checkout-modal-content");
  const closeBtn = modal.querySelector(".checkout-modal-close");
  const backdrop = modal.querySelector(".checkout-modal-backdrop");

  function openCheckout() {
    const summary = cart.getSummary();
    if (summary.items.length === 0) {
      showToast("Your cart is empty! Add delicious snacks and bakery items first.");
      return;
    }
    renderCheckoutSteps();
    modal.classList.add("active");
    document.body.classList.add("modal-open");
  }

  function closeCheckout() {
    modal.classList.remove("active");
    document.body.classList.remove("modal-open");
  }

  window.addEventListener("checkout:open", openCheckout);
  if (closeBtn) closeBtn.onclick = closeCheckout;
  if (backdrop) backdrop.onclick = closeCheckout;

  function renderCheckoutSteps() {
    const summary = cart.getSummary();
    const pendingUpiOrderId = "KB-UPI-" + Math.floor(100000 + Math.random() * 900000);
    const upiDeepLink = buildUpiDeepLink(summary.grandTotal, `Order ${pendingUpiOrderId}`);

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
            <div class="checkout-section">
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
            <div class="checkout-section">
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
                <span>🔒 Complete <strong>Contact Information</strong> &amp; <strong>Delivery Address</strong> above to unlock QR &amp; Payment.</span>
                <div class="payment-missing-list" id="payment-missing-list"></div>
              </div>

              <div class="payment-options-grid" id="payment-options-wrapper" aria-disabled="true">
                <label class="payment-option selected">
                  <input type="radio" name="payment_method" value="upi" checked disabled>
                  <div class="payment-meta">
                    <div class="payment-name">⚡ SBI UPI / BharatQR &amp; WhatsApp (GPay • PhonePe • BHIM • Paytm)</div>
                    <div class="payment-desc">Scan QR, pay ₹${summary.grandTotal.toLocaleString('en-IN')}, enter 12-digit Transaction ID &amp; send on WhatsApp</div>
                  </div>
                  <span class="pay-tag" style="background:#e8f5ed; color:#166534; font-weight:800;">Recommended</span>
                </label>

                <!-- Inline Yono SBI Merchant QR & Transaction ID Panel -->
                <div class="sbi-upi-panel active" id="sbi-upi-payment-panel">
                  <div class="sbi-merchant-header">
                    <div class="sbi-merchant-badges">
                      <span class="sbi-brand-chip">yono SBI Merchant</span>
                      <span class="sbi-bharatqr-chip">BharatQR • SBI Payments</span>
                    </div>
                    <span class="sbi-verified-chip">✓ Verified Outlet</span>
                  </div>

                  <div class="sbi-amount-banner">
                    <div>
                      <span>Amount to Pay via UPI:</span>
                      <div class="sbi-order-ref-sub">Order Ref: <code>${pendingUpiOrderId}</code></div>
                    </div>
                    <strong>₹${summary.grandTotal.toLocaleString('en-IN')}</strong>
                  </div>

                  <div class="sbi-qr-grid">
                    <div class="sbi-qr-box">
                      <img src="${SBI_MERCHANT_PAYMENT.qrImage}" alt="REAL KEERTHI BAKERY SBI BharatQR Code" class="sbi-qr-img">
                      <div class="sbi-qr-caption">Scan with any UPI / Bank app</div>
                      <a href="${SBI_MERCHANT_PAYMENT.qrCardImage}" download="Keerthi-Bakery-SBI-QR.jpg" class="btn-save-qr">
                        ⬇ Save QR Card
                      </a>
                    </div>

                    <div class="sbi-details-col">
                      <div class="sbi-merchant-meta">
                        <div class="sbi-merchant-name">${SBI_MERCHANT_PAYMENT.outletLabel}</div>
                        <div class="sbi-merchant-ids">MID: ${SBI_MERCHANT_PAYMENT.mid} • TID: ${SBI_MERCHANT_PAYMENT.tid}</div>
                        <div class="sbi-merchant-loc">${SBI_MERCHANT_PAYMENT.location}</div>
                      </div>

                      <div class="sbi-vpa-box">
                        <span class="sbi-vpa-label">Official UPI ID</span>
                        <div class="sbi-vpa-row">
                          <code class="sbi-vpa-code" id="sbi-upi-id-text">${SBI_MERCHANT_PAYMENT.upiId}</code>
                          <button type="button" class="btn-copy-vpa" id="btn-copy-upi" disabled>Copy</button>
                        </div>
                      </div>

                      <a href="${upiDeepLink}" class="btn-open-upi-app" id="btn-open-upi-app">
                        <span>📱 Open UPI App &amp; Pay ₹${summary.grandTotal.toLocaleString('en-IN')}</span>
                      </a>

                      <div class="sbi-accepted-apps">
                        Accepts: Yono SBI • BHIM • GPay • PhonePe • Paytm • RuPay/Visa/MC
                      </div>
                    </div>
                  </div>

                  <div class="sbi-utr-box">
                    <label for="cust-utr" class="sbi-utr-label">
                      <span>2. Enter 12-Digit UPI Transaction ID / UTR after paying *</span>
                      <span class="utr-digit-status" id="utr-digit-status">0/12 digits</span>
                    </label>
                    <input
                      type="text"
                      id="cust-utr"
                      class="input-field utr-input"
                      inputmode="numeric"
                      autocomplete="off"
                      maxlength="24"
                      disabled
                      placeholder="e.g. 435189204512 (12-digit UTR / UPI Ref No.)"
                    >
                    <div class="sbi-utr-hint" id="utr-helper-msg">
                      Find the 12-digit UTR / UPI Transaction ID in your GPay, PhonePe, Paytm, or BHIM payment receipt.
                    </div>
                  </div>
                </div>

                <label class="payment-option">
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

    bindCheckoutEvents(pendingUpiOrderId);
  }

  function bindCheckoutEvents(pendingUpiOrderId) {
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
    const upiPanel = modalContent.querySelector("#sbi-upi-payment-panel");
    const utrInput = modalContent.querySelector("#cust-utr");
    const utrStatus = modalContent.querySelector("#utr-digit-status");
    const utrHelper = modalContent.querySelector("#utr-helper-msg");
    const copyUpiBtn = modalContent.querySelector("#btn-copy-upi");
    const summary = cart.getSummary();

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
        {
          ok: nameVal.length >= 2,
          label: "Full Name",
          el: nameInput
        },
        {
          ok: phoneDigits.length >= 10 && phoneDigits.length <= 12,
          label: "10-digit Mobile Number",
          el: phoneInput
        },
        {
          ok: !emailVal || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal),
          label: "Valid Email Address",
          el: emailInput
        },
        {
          ok: addressVal.length >= 5,
          label: "Delivery Address",
          el: addressInput
        },
        {
          ok: cityVal.length > 0,
          label: "City / Region",
          el: citySelect
        },
        {
          ok: /^\d{6}$/.test(pincodeVal),
          label: "6-digit Pincode",
          el: pincodeInput
        }
      ];

      checks.forEach((chk) => {
        if (!chk.ok) {
          missing.push(chk.label);
          if (!firstInvalidInput) firstInvalidInput = chk.el;
        }
      });

      return {
        isValid: missing.length === 0,
        missing,
        checks,
        firstInvalidInput
      };
    }

    function highlightMissingFields(checks) {
      checks.forEach((chk) => {
        if (!chk.el) return;
        chk.el.classList.toggle("field-invalid", !chk.ok);
      });
    }

    function getSelectedMethod() {
      const selectedRadio = form.querySelector("input[name='payment_method']:checked");
      return selectedRadio ? selectedRadio.value : "upi";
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
      if (method === "upi") {
        btnText.textContent = `💬 Confirm UPI Order & Send on WhatsApp • ₹${summary.grandTotal.toLocaleString('en-IN')}`;
        placeBtn.style.setProperty("background", "linear-gradient(135deg, #16a34a 0%, #15803d 100%)", "important");
        placeBtn.style.setProperty("box-shadow", "0 8px 22px rgba(22, 163, 74, 0.38)", "important");
      } else {
        btnText.textContent = `📦 Confirm Cash on Delivery Order • ₹${summary.grandTotal.toLocaleString('en-IN')}`;
        placeBtn.style.setProperty("background", "linear-gradient(135deg, #8d191d 0%, #631013 100%)", "important");
        placeBtn.style.setProperty("box-shadow", "0 8px 22px rgba(141, 25, 29, 0.45)", "important");
      }
    }

    function syncPaymentPanelVisibility(isUnlocked) {
      const isUpi = getSelectedMethod() === "upi";
      if (upiPanel) {
        upiPanel.classList.toggle("active", isUpi);
        upiPanel.style.display = isUpi ? "block" : "none";
      }
      if (utrInput) {
        utrInput.disabled = !isUnlocked || !isUpi;
        utrInput.required = isUnlocked && isUpi;
        if (!isUpi || !isUnlocked) {
          utrInput.classList.remove("input-error");
        }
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
      if (copyUpiBtn) {
        copyUpiBtn.disabled = !unlocked;
      }
      if (lockPill) {
        lockPill.textContent = unlocked ? "✓ Ready" : "🔒 Locked";
        lockPill.classList.toggle("unlocked", unlocked);
      }
      if (lockBanner) {
        lockBanner.style.display = unlocked ? "none" : "block";
      }
      if (missingListEl && !unlocked) {
        missingListEl.textContent = `Required: ${state.missing.join(" • ")}`;
      }

      syncPaymentPanelVisibility(unlocked);
      updatePayButtonState(unlocked);
      return state;
    }

    function updateUtrFeedback() {
      if (!utrInput || !utrStatus || !utrHelper) return;
      const raw = utrInput.value.replace(/\s+/g, "");
      const hasNonDigit = /[^\d]/.test(raw);
      const digitsOnly = raw.replace(/\D/g, "");

      utrInput.classList.remove("input-error");

      if (!raw) {
        utrStatus.textContent = "0/12 digits";
        utrStatus.className = "utr-digit-status";
        utrHelper.textContent = "Find the 12-digit UTR / UPI Transaction ID in your GPay, PhonePe, Paytm, or BHIM payment receipt.";
        utrHelper.className = "sbi-utr-hint";
        return;
      }

      if (hasNonDigit) {
        utrStatus.textContent = `${digitsOnly.length}/12 digits`;
        utrStatus.className = "utr-digit-status invalid";
        utrHelper.textContent = "Enter the 12-digit numeric UTR / UPI Transaction ID only (not the T... ID).";
        utrHelper.className = "sbi-utr-hint error";
        return;
      }

      if (/^\d{12}$/.test(raw)) {
        utrStatus.textContent = "✓ 12/12 digits";
        utrStatus.className = "utr-digit-status valid";
        utrHelper.textContent = "Valid 12-digit Transaction ID ready for WhatsApp & order confirmation.";
        utrHelper.className = "sbi-utr-hint success";
      } else {
        utrStatus.textContent = `${raw.length}/12 digits`;
        utrStatus.className = "utr-digit-status";
        utrHelper.textContent = raw.length > 12
          ? "Transaction ID / UTR must be exactly 12 digits."
          : `Enter ${12 - raw.length} more digit${12 - raw.length === 1 ? '' : 's'} from your UPI payment receipt.`;
        utrHelper.className = raw.length > 12 ? "sbi-utr-hint error" : "sbi-utr-hint";
      }
    }

    [nameInput, phoneInput, emailInput, addressInput, citySelect, pincodeInput].forEach((el) => {
      if (!el) return;
      el.addEventListener("input", () => syncPaymentLockState(false));
      el.addEventListener("change", () => syncPaymentLockState(false));
    });

    if (utrInput) {
      utrInput.addEventListener("input", updateUtrFeedback);
    }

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
            showToast(`Please complete ${state.missing[0]} before paying.`);
          }
        }
      });
    }

    if (copyUpiBtn) {
      copyUpiBtn.addEventListener("click", async () => {
        if (!getValidationState().isValid) return;
        try {
          await navigator.clipboard.writeText(SBI_MERCHANT_PAYMENT.upiId);
          copyUpiBtn.textContent = "✓ Copied";
          if (typeof showToast === "function") {
            showToast(`Copied UPI ID: ${SBI_MERCHANT_PAYMENT.upiId}`);
          }
          setTimeout(() => {
            copyUpiBtn.textContent = "Copy";
          }, 2200);
        } catch (err) {
          if (typeof showToast === "function") {
            showToast(`UPI ID: ${SBI_MERCHANT_PAYMENT.upiId}`);
          }
        }
      });
    }

    // Payment method radio selection styling
    modalContent.querySelectorAll(".payment-option").forEach(opt => {
      opt.addEventListener("click", () => {
        const state = getValidationState();
        if (!state.isValid) return;
        modalContent.querySelectorAll(".payment-option").forEach(o => o.classList.remove("selected"));
        opt.classList.add("selected");
        const radio = opt.querySelector("input[type='radio']");
        if (radio) {
          radio.checked = true;
          syncPaymentPanelVisibility(true);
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

      // Case 1: SBI UPI / BharatQR + Required 12-digit Transaction ID + WhatsApp
      if (paymentMethod === "upi") {
        const cleanUtr = (utrInput?.value || "").replace(/\s+/g, "");
        if (!/^\d{12}$/.test(cleanUtr)) {
          if (utrInput) {
            utrInput.classList.add("input-error");
            utrInput.scrollIntoView({ behavior: "smooth", block: "center" });
            utrInput.focus();
          }
          if (utrStatus) {
            utrStatus.textContent = "12 digits required";
            utrStatus.className = "utr-digit-status invalid";
          }
          if (utrHelper) {
            utrHelper.textContent = "Please enter a valid 12-digit numeric UPI Transaction ID / UTR after paying via SBI QR.";
            utrHelper.className = "sbi-utr-hint error";
          }
          if (typeof showToast === "function") {
            showToast("Please enter your 12-digit UPI Transaction ID / UTR from your payment receipt.");
          }
          return;
        }

        if (placeBtn) placeBtn.disabled = true;
        if (btnSpinner) btnSpinner.style.display = "inline-block";
        if (btnText) btnText.textContent = "Confirming Order & Opening WhatsApp...";

        const orderItems = [...summary.items];
        const grandTotal = summary.grandTotal;
        const waUrl = buildWhatsAppUrl({
          orderId: pendingUpiOrderId,
          customerName,
          phone,
          email,
          address,
          city,
          pincode,
          items: orderItems,
          subtotal: summary.subtotal,
          discount: summary.discount,
          couponCode: summary.appliedCoupon?.code || null,
          deliveryFee: summary.deliveryFee,
          total: grandTotal,
          paymentMethod: "SBI UPI / BharatQR",
          paymentId: cleanUtr,
          isCod: false
        });

        // Open WhatsApp synchronously on user submit with full order details + UTR
        try {
          window.open(waUrl, "_blank", "noopener");
        } catch (err) {}

        cart.clear();
        try {
          confetti({ particleCount: 140, spread: 90, origin: { y: 0.6 } });
        } catch (err) {}

        renderOrderSuccess(pendingUpiOrderId, customerName, phone, city, grandTotal, orderItems, {
          method: "SBI UPI / BharatQR",
          paymentId: cleanUtr,
          email,
          address,
          pincode,
          subtotal: summary.subtotal,
          deliveryFee: summary.deliveryFee,
          discount: summary.discount,
          couponCode: summary.appliedCoupon?.code || null,
          waUrl
        });
        return;
      }

      // Case 2: Cash on Delivery (COD)
      if (placeBtn) placeBtn.disabled = true;
      if (btnSpinner) btnSpinner.style.display = "inline-block";
      if (btnText) btnText.textContent = "Placing Cash on Delivery Order...";

      setTimeout(() => {
        const orderId = "KB-COD-" + Math.floor(100000 + Math.random() * 900000);
        const orderItems = [...summary.items];
        const grandTotal = summary.grandTotal;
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
          couponCode: summary.appliedCoupon?.code || null,
          deliveryFee: summary.deliveryFee,
          total: grandTotal,
          paymentMethod: "Cash on Delivery (COD)",
          paymentId: null,
          isCod: true
        });
        cart.clear();
        try {
          confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
        } catch (err) {}
        renderOrderSuccess(orderId, customerName, phone, city, grandTotal, orderItems, {
          method: "Cash on Delivery (COD)",
          paymentId: null,
          email,
          address,
          pincode,
          subtotal: summary.subtotal,
          deliveryFee: summary.deliveryFee,
          discount: summary.discount,
          couponCode: summary.appliedCoupon?.code || null,
          waUrl
        });
      }, 550);
    };
  }

  function renderOrderSuccess(orderId, customerName, phone, city, total, items, paymentInfo = {}) {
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
      paymentMethod: paymentInfo.method || (isCod ? "Cash on Delivery (COD)" : "SBI UPI / BharatQR"),
      paymentId: paymentInfo.paymentId || null,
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
          paymentMethod: paymentInfo.method || (isCod ? "Cash on Delivery (COD)" : "SBI UPI / BharatQR"),
          paymentId: paymentInfo.paymentId || null
        })
      }).catch(e => console.warn("Orders API sync warning:", e));
    } catch (e) {}

    modalContent.innerHTML = `
      <div class="order-success-card">
        <div class="success-icon-wrap">
          <span class="success-checkmark">✓</span>
        </div>
        <div class="success-tag">Order Confirmed • Keerthi Bakery Kadavathur</div>
        <h2>Thank You, ${customerName}!</h2>
        <p class="success-subtitle">Your fresh snacks order has been placed successfully and assigned for immediate packing at our Kadavathur facility for dispatch via <strong>India Post Speed Post</strong> to <strong>${city}</strong>.</p>

        <div class="order-id-pill" style="display: flex; flex-direction: column; gap: 4px; align-items: center;">
          <div>
            <span>Order Reference:</span>
            <strong>${orderId}</strong>
          </div>
          ${paymentInfo.paymentId ? `
            <div style="font-size: 12px; color: #166534; font-weight: 700;">
              ✓ UPI Transaction ID / UTR: <code>${paymentInfo.paymentId}</code>
            </div>
            <div style="font-size: 11px; color: #5a4d41;">
              Merchant: ${SBI_MERCHANT_PAYMENT.outletLabel} (${SBI_MERCHANT_PAYMENT.upiId})
            </div>
          ` : isCod ? `
            <div style="font-size: 11px; color: #b45309; font-weight: 600;">
              💵 Cash on Delivery: Pay ₹${total.toLocaleString('en-IN')} upon delivery
            </div>
          ` : ''}
        </div>

        <div class="order-timeline">
          <div class="timeline-step done">
            <span class="timeline-dot">✓</span>
            <span class="timeline-text">Order Received</span>
          </div>
          <div class="timeline-step active">
            <span class="timeline-dot">🔥</span>
            <span class="timeline-text">Aroma-Seal Packing</span>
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
            <span>Total ${isCod ? 'Payable (COD)' : 'Paid via UPI'}</span>
            <span>₹${total.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div class="success-actions">
          <a href="${waUrl}" 
             target="_blank" class="btn-whatsapp-order" style="background:#25d366 !important; color:#ffffff !important; padding:12px 22px !important; border-radius:10px !important; font-weight:800 !important; font-size:0.92rem !important; text-decoration:none !important; display:inline-flex !important; align-items:center !important; justify-content:center !important; gap:8px !important; box-shadow:0 6px 18px rgba(37,211,102,0.4) !important; border:none !important;">
            <span style="font-size: 1.1rem; line-height: 1;">💬</span> <span style="color:#ffffff !important; font-weight:800 !important;">${isCod ? 'Track Order on WhatsApp' : 'Send Order & Transaction ID on WhatsApp'}</span>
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
