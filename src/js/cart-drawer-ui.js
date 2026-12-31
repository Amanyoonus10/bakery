import { cart } from "./cart.js";
import { isPaymentsBlocked, WHATSAPP_PAYMENT_CONFIG, buildWhatsAppEnquiryUrl } from "./checkout-modal.js";

export function initCartDrawerUI(showToast) {
  const drawer = document.getElementById("cart-drawer");
  const drawerBackdrop = document.getElementById("cart-drawer-backdrop");
  const drawerCloseBtn = document.getElementById("cart-drawer-close");
  const drawerItemsContainer = document.getElementById("cart-drawer-items") || document.getElementById("cart-drawer-items-list");
  const drawerFooter = document.getElementById("cart-drawer-footer");
  const drawerCountHeader = document.getElementById("drawer-item-count") || document.getElementById("cart-drawer-item-count");
  const freeShippingBar = document.getElementById("free-shipping-progress-bar") || document.getElementById("cart-progress-bar");
  const freeShippingText = document.getElementById("free-shipping-text") || document.getElementById("cart-shipping-msg");
  const freeShippingMeter = document.getElementById("free-shipping-meter") || document.querySelector(".free-shipping-meter, .cart-shipping-bar");
  const headerCartCountPills = document.querySelectorAll(".cart-count-badge");
  const headerCartTotalPill = document.getElementById("header-cart-total");

  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add("active");
    drawer.classList.add("open");
    if (drawerBackdrop) {
      drawerBackdrop.classList.add("active");
      drawerBackdrop.classList.add("open");
    }
    document.body.classList.add("drawer-open");
    renderDrawer();
  }

  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.remove("active");
    drawer.classList.remove("open");
    if (drawerBackdrop) {
      drawerBackdrop.classList.remove("active");
      drawerBackdrop.classList.remove("open");
    }
    document.body.classList.remove("drawer-open");
  }

  // Open & Close triggers
  window.addEventListener("cart:open", openDrawer);
  window.addEventListener("cart:close", closeDrawer);
  document.querySelectorAll(".cart-trigger-btn").forEach(btn => {
    btn.addEventListener("click", openDrawer);
  });

  if (drawerCloseBtn) drawerCloseBtn.onclick = closeDrawer;
  if (drawerBackdrop) drawerBackdrop.onclick = closeDrawer;

  function renderDrawer() {
    const summary = cart.getSummary();

    // Update Header badges
    headerCartCountPills.forEach(pill => {
      pill.textContent = summary.count;
      pill.style.display = summary.count > 0 ? "inline-flex" : "none";
    });
    if (headerCartTotalPill) {
      headerCartTotalPill.textContent = `₹${summary.subtotal}`;
    }
    if (drawerCountHeader) {
      drawerCountHeader.textContent = `${summary.count} item${summary.count === 1 ? '' : 's'}`;
    }

    // Free Shipping Bar
    if (freeShippingBar && freeShippingText) {
      const fs = summary.freeShipping;
      freeShippingBar.style.width = `${fs.progress}%`;
      if (fs.qualified) {
        freeShippingBar.classList.add("completed");
        freeShippingText.innerHTML = `🎉 <strong>Hurrah!</strong> You unlocked <strong>FREE Delivery</strong> across Kerala &amp; India!`;
      } else {
        freeShippingBar.classList.remove("completed");
        freeShippingText.innerHTML = `Add <strong>₹${fs.remaining}</strong> more for <strong>FREE Delivery</strong> across Kerala &amp; India`;
      }
    }

    // Empty State
    if (summary.items.length === 0) {
      if (drawerItemsContainer) {
        drawerItemsContainer.innerHTML = `
          <div class="empty-cart-state">
            <div class="empty-cart-icon-wrap">
              <span class="empty-snack-emoji">🛍️</span>
            </div>
            <h3 class="empty-cart-title">Your Fresh Cart is Empty</h3>
            <p class="empty-cart-desc">
              Experience the authentic taste of 100% pure cold-pressed coconut oil banana chips, roasted sharkkara upperi, and crunchy Malabar snacks!
            </p>
            <button type="button" class="btn-explore-snacks" id="drawer-explore-btn">
              <span>Explore Kerala Snacks</span>
              <i class="ri-arrow-right-line"></i>
            </button>
            <div class="empty-quick-shortcuts">
              <span class="shortcuts-title">Popular Snacks:</span>
              <div class="shortcuts-row">
                <button type="button" class="quick-chip" data-scroll="products-section">🍌 Banana Chips</button>
                <button type="button" class="quick-chip" data-scroll="coverflow-section">🍯 Jaggery Upperi</button>
                <button type="button" class="quick-chip" data-scroll="products-section">🌶️ Spicy Mixture</button>
                <button type="button" class="quick-chip" data-scroll="coverflow-section">🍪 Spiral Biscuits</button>
              </div>
            </div>
          </div>
        `;

        const expBtn = drawerItemsContainer.querySelector("#drawer-explore-btn");
        if (expBtn) {
          expBtn.onclick = () => {
            closeDrawer();
            const target = document.getElementById("coverflow-section") || document.getElementById("products-section");
            if (target) target.scrollIntoView({ behavior: "smooth" });
          };
        }

        drawerItemsContainer.querySelectorAll(".quick-chip").forEach(chip => {
          chip.onclick = () => {
            closeDrawer();
            const secId = chip.dataset.scroll;
            const target = document.getElementById(secId) || document.getElementById("products-section");
            if (target) target.scrollIntoView({ behavior: "smooth" });
          };
        });
      }

      if (freeShippingMeter) freeShippingMeter.style.display = "none";
      if (drawerFooter) drawerFooter.style.display = "none";
      return;
    }

    // Active Cart with items
    if (freeShippingMeter) freeShippingMeter.style.display = "block";
    if (drawerFooter) drawerFooter.style.display = "block";

    // Items list
    if (drawerItemsContainer) {
      drawerItemsContainer.innerHTML = `
        <div class="cart-items-list">
          ${summary.items.map(item => `
            <div class="drawer-cart-item" data-key="${item.itemKey}">
              <img src="${item.image || '/images/keerthi_pouch_cutout.png'}" alt="${item.name}" class="item-thumb" onerror="this.src='/images/keerthi_pouch_cutout.png'">
              <div class="item-details">
                <div class="item-title-row">
                  <h4 class="item-name">${item.name}</h4>
                  <button type="button" class="item-remove-btn" data-key="${item.itemKey}" title="Remove item" aria-label="Remove item">✕</button>
                </div>

                <div class="item-meta-tags">
                  <span class="meta-tag tag-weight">${item.weight || '500g Pack'}</span>
                  <span class="meta-tag tag-pure">🥥 Pure Coconut Oil</span>
                </div>

                <div class="item-bottom-row">
                  <div class="quantity-control">
                    <button type="button" class="qty-btn minus" data-key="${item.itemKey}" aria-label="Decrease quantity">-</button>
                    <span class="qty-val">${item.quantity}</span>
                    <button type="button" class="qty-btn plus" data-key="${item.itemKey}" aria-label="Increase quantity">+</button>
                  </div>
                  <div class="item-total-price">
                    ₹${(item.unitPrice * item.quantity).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>

        <!-- Freshness Packaging & Delivery Option -->
        <div class="drawer-slot-section">
          <div class="slot-title">📦 Delivery &amp; Packaging Preference</div>
          <div class="slot-inputs-row">
            <select id="drawer-slot-time" class="drawer-select">
              <option value="India Post Speed Post (24-48 Hours)">📮 India Post Speed Post (24-48 Hours)</option>
              <option value="Kadavathur Store Pickup">🏪 Kadavathur Head Office Pickup</option>
            </select>
            <div class="drawer-packaging-badge">
              <i class="ri-shield-check-line"></i> Aroma-Lock Freshness Box (FREE)
            </div>
          </div>
        </div>

        <!-- Special packing Instructions -->
        <div class="drawer-instruction-box">
          <input type="text" id="drawer-chef-notes" class="drawer-input" 
            placeholder="Special packing notes (e.g., extra bubble wrap for travel)..." 
            value="${summary.specialInstruction || ''}">
        </div>
      `;

      bindDrawerItemEvents();
    }

    // Render Drawer Footer Breakdown
    if (drawerFooter) {
      drawerFooter.innerHTML = `
        <!-- Bill Details Breakdown -->
        <div class="price-breakdown">
          <div style="font-size: 0.85rem; font-weight: 800; color: #2c1810; margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">
            <span>📋</span> Bill Details
          </div>
          <div class="breakdown-row">
            <span>Items Subtotal</span>
            <span>₹${summary.subtotal.toLocaleString('en-IN')}</span>
          </div>
          ${summary.discount > 0 ? `
            <div class="breakdown-row row-discount">
              <span>Coupon Discount (${summary.appliedCoupon?.code})</span>
              <span>-₹${summary.discount.toLocaleString('en-IN')}</span>
            </div>
          ` : ''}
          <div class="breakdown-row">
            <span>Delivery Fee</span>
            <span>${summary.deliveryFee === 0 ? '<span class="text-free">FREE</span>' : `₹${summary.deliveryFee}`}</span>
          </div>
          <div class="breakdown-row row-total">
            <span>To Pay</span>
            <span class="total-amount">₹${summary.grandTotal.toLocaleString('en-IN')}</span>
          </div>
        </div>

        ${isPaymentsBlocked() ? `
          <div class="drawer-payments-paused-box" style="background:#fffbeb; border:1px solid rgba(217,119,6,0.35); border-left:4px solid #d97706; border-radius:10px; padding:10px 12px; margin-bottom:10px; text-align:left; font-size:0.8rem; color:#78350f; line-height:1.45;">
            <div style="font-weight:800; color:#92400e; margin-bottom:2px;">🔒 Online payments are temporarily paused</div>
            <div>Checkout is blocked for now. <a href="${buildWhatsAppEnquiryUrl()}" target="_blank" rel="noopener" style="color:#15803d; font-weight:800; text-decoration:underline;">Contact WhatsApp (${WHATSAPP_PAYMENT_CONFIG.displayPhone})</a></div>
          </div>

          <button type="button" id="drawer-checkout-btn" class="btn-checkout" disabled aria-disabled="true" style="background:#94a3b8 !important; color:#ffffff !important; cursor:not-allowed !important; opacity:0.85 !important; box-shadow:none !important;">
            <span class="checkout-btn-text">🔒 Online Payments Paused</span>
            <span class="checkout-price">Blocked</span>
          </button>

          <div class="drawer-trust-icons" style="margin-top: 10px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 0.78rem; color: #64748b;">
            <a href="${buildWhatsAppEnquiryUrl()}" target="_blank" rel="noopener" style="color:#15803d; font-weight:700; text-decoration:none;"><i class="ri-whatsapp-fill"></i> WhatsApp Support: ${WHATSAPP_PAYMENT_CONFIG.displayPhone}</a>
          </div>
        ` : `
          <button type="button" id="drawer-checkout-btn" class="btn-checkout">
            <span class="checkout-btn-text">Proceed to Checkout</span>
            <span class="checkout-price">₹${summary.grandTotal.toLocaleString('en-IN')} ➔</span>
          </button>

          <div class="drawer-trust-icons" style="margin-top: 10px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 0.78rem; color: #64748b;">
            <span><i class="ri-shield-check-fill"></i> Razorpay (UPI / Cards / Netbanking) • Cash on Delivery (COD)</span>
          </div>
        `}
      `;

      bindFooterEvents();
    }
  }

  function bindDrawerItemEvents() {
    // Quantity Plus
    drawerItemsContainer.querySelectorAll(".qty-btn.plus").forEach(btn => {
      btn.onclick = () => {
        cart.updateQuantity(btn.dataset.key, 1);
        renderDrawer();
      };
    });

    // Quantity Minus
    drawerItemsContainer.querySelectorAll(".qty-btn.minus").forEach(btn => {
      btn.onclick = () => {
        cart.updateQuantity(btn.dataset.key, -1);
        renderDrawer();
      };
    });

    // Remove item
    drawerItemsContainer.querySelectorAll(".item-remove-btn").forEach(btn => {
      btn.onclick = () => {
        cart.removeItem(btn.dataset.key);
        renderDrawer();
        showToast("Item removed from cart");
      };
    });

    // Slot date & time
    const slotTime = drawerItemsContainer.querySelector("#drawer-slot-time");
    if (slotTime) {
      slotTime.onchange = () => cart.setDeliverySlot(new Date().toISOString().split("T")[0], slotTime.value);
    }

    // Chef notes
    const chefInput = drawerItemsContainer.querySelector("#drawer-chef-notes");
    if (chefInput) {
      chefInput.onchange = (e) => cart.setSpecialInstruction(e.target.value);
    }
  }

  function bindFooterEvents() {
    // Apply coupon
    const applyBtn = drawerFooter.querySelector("#apply-coupon-btn");
    const codeInput = drawerFooter.querySelector("#coupon-code-input");
    if (applyBtn && codeInput) {
      applyBtn.onclick = () => {
        const res = cart.applyCoupon(codeInput.value);
        showToast(res.message);
        renderDrawer();
      };
      codeInput.onkeydown = (e) => {
        if (e.key === "Enter") {
          applyBtn.click();
        }
      };
    }

    // Quick coupon pills
    drawerFooter.querySelectorAll(".quick-pill").forEach(pill => {
      pill.onclick = () => {
        const res = cart.applyCoupon(pill.dataset.code);
        showToast(res.message);
        renderDrawer();
      };
    });

    // Remove coupon
    const removeCouponBtn = drawerFooter.querySelector("#remove-coupon-btn");
    if (removeCouponBtn) {
      removeCouponBtn.onclick = () => {
        cart.removeCoupon();
        showToast("Coupon removed");
        renderDrawer();
      };
    }

    // Checkout button - Opens Express Checkout Modal
    const checkoutBtn = drawerFooter.querySelector("#drawer-checkout-btn");
    if (checkoutBtn) {
      checkoutBtn.onclick = () => {
        if (isPaymentsBlocked()) {
          showToast(`Online payments are temporarily paused. Contact WhatsApp ${WHATSAPP_PAYMENT_CONFIG.displayPhone}.`);
          return;
        }
        const summary = cart.getSummary();
        if (summary.items.length === 0) {
          showToast("Your cart is empty! Add snacks first.");
          return;
        }
        closeDrawer();
        window.dispatchEvent(new CustomEvent("checkout:open"));
      };
    }
  }

  // Listen to cart state and payment readiness changes
  window.addEventListener("cart:updated", renderDrawer);
  window.addEventListener("payments:config", renderDrawer);
  renderDrawer();
}
