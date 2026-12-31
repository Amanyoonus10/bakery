import { PRODUCTS } from "../data/products.js";
import { fetchLiveInventory, isSoldOut, getSoldOutList, updateCloudStock } from "./inventory.js";

// Global Admin State
let adminPin = sessionStorage.getItem("keerthi_admin_pin") || "";
let orders = [];
let soldOutList = [];
let currentTab = "orders";
let orderSearchQuery = "";
let orderStatusFilter = "all";
let invSearchQuery = "";
let invCategoryFilter = "all";
let refreshInterval = null;

// Toast Helper
function showToast(message, type = "success") {
  const container = document.getElementById("admin-toasts");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `admin-toast ${type}`;
  toast.innerHTML = `
    <span>${type === "success" ? "✓" : "⚠️"}</span>
    <span>${message}</span>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(30px)";
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 250);
  }, 3200);
}

// ── Authentication & Lock Screen ──
function initAuth() {
  const overlay = document.getElementById("pinLockOverlay");
  const pinInput = document.getElementById("pinInput");
  const unlockBtn = document.getElementById("btnUnlockPin");
  const errorMsg = document.getElementById("pinErrorMsg");
  const logoutBtn = document.getElementById("btnAdminLogout");

  if (!overlay) return;

  if (adminPin) {
    // Try auto-login with stored PIN
    verifyAndLogin(adminPin, false);
  } else {
    overlay.style.display = "flex";
  }

  if (unlockBtn && pinInput) {
    unlockBtn.onclick = () => {
      const entered = pinInput.value.trim();
      if (!entered) {
        if (errorMsg) errorMsg.textContent = "Please enter 4-digit PIN";
        return;
      }
      verifyAndLogin(entered, true);
    };

    pinInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        unlockBtn.click();
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.onclick = () => {
      sessionStorage.removeItem("keerthi_admin_pin");
      adminPin = "";
      if (refreshInterval) clearInterval(refreshInterval);
      if (overlay) {
        overlay.style.display = "flex";
        if (pinInput) pinInput.value = "";
        if (errorMsg) errorMsg.textContent = "";
      }
    };
  }
}

async function verifyAndLogin(enteredPin, isManual = true) {
  const errorMsg = document.getElementById("pinErrorMsg");
  const overlay = document.getElementById("pinLockOverlay");
  const unlockBtn = document.getElementById("btnUnlockPin");

  if (unlockBtn) unlockBtn.textContent = "Verifying...";

  try {
    const res = await fetch(`/api/orders?pin=${encodeURIComponent(enteredPin)}`);
    if (res.ok) {
      adminPin = enteredPin;
      sessionStorage.setItem("keerthi_admin_pin", adminPin);
      if (overlay) overlay.style.display = "none";
      if (errorMsg) errorMsg.textContent = "";
      showToast("Welcome back, Keerthi Admin!");
      startAdminSession();
    } else {
      if (errorMsg) errorMsg.textContent = "Incorrect PIN. Please try again.";
      if (overlay) overlay.style.display = "flex";
      sessionStorage.removeItem("keerthi_admin_pin");
      adminPin = "";
    }
  } catch (err) {
    console.error("Auth verify error:", err);
    if (errorMsg) errorMsg.textContent = "Connection failed. Please check network.";
  } finally {
    if (unlockBtn) unlockBtn.textContent = "Unlock Dashboard 🔓";
  }
}

// ── Admin Session Startup ──
function startAdminSession() {
  loadLiveOrders();
  loadLiveInventory();
  loadGatewayHealth();

  // Setup auto-refresh every 25 seconds for orders
  if (refreshInterval) clearInterval(refreshInterval);
  refreshInterval = setInterval(() => {
    if (currentTab === "orders") {
      loadLiveOrders(false);
    }
  }, 25000);
}

async function loadGatewayHealth() {
  const titleEl = document.getElementById("gatewayHealthTitle");
  const descEl = document.getElementById("gatewayHealthDesc");
  const badgeEl = document.getElementById("gatewayHealthBadge");
  if (!titleEl || !descEl || !badgeEl) return;

  try {
    const res = await fetch("/api/razorpay-order", { cache: "no-store" });
    const data = await res.json();
    if (data.paymentsEnabled) {
      const isLive = data.mode === "live";
      titleEl.textContent = isLive ? "Razorpay Payment Gateway (Live Mode)" : "Razorpay Payment Gateway (Test Mode)";
      descEl.textContent = `Key ID: ${data.keyId || "Configured"} • Server Signature & Webhook Ready`;
      badgeEl.textContent = isLive ? "Live" : "Test Mode";
      badgeEl.style.background = isLive ? "#dcfce7" : "#fef3c7";
      badgeEl.style.color = isLive ? "#15803d" : "#92400e";
    } else {
      titleEl.textContent = "Razorpay Payment Gateway (Paused)";
      descEl.textContent = data.reason === "force_paused"
        ? "Paused via PAYMENTS_BLOCKED=true in Vercel Env Vars"
        : "Set RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in Vercel Env Vars to unlock checkout";
      badgeEl.textContent = "Paused";
      badgeEl.style.background = "#fee2e2";
      badgeEl.style.color = "#991b1b";
    }
  } catch {
    descEl.textContent = "Unable to check Razorpay gateway configuration";
  }
}

// ── Orders Board Management ──
async function loadLiveOrders(showNotification = true) {
  if (!adminPin) return;

  try {
    const res = await fetch(`/api/orders?pin=${encodeURIComponent(adminPin)}`);
    if (res.ok) {
      const data = await res.json();
      orders = Array.isArray(data.orders) ? data.orders : [];
      updateOrderMetrics();
      renderOrders();
      if (showNotification) {
        showToast(`Synced ${orders.length} orders from cloud!`);
      }
    }
  } catch (err) {
    console.error("Failed to load orders:", err);
  }
}

function updateOrderMetrics() {
  const totalEl = document.getElementById("metricTotalOrders");
  const pendingEl = document.getElementById("metricPendingOrders");
  const dispatchedEl = document.getElementById("metricDispatchedOrders");
  const deliveredEl = document.getElementById("metricDeliveredOrders");
  const revenueEl = document.getElementById("metricTotalRevenue");
  const tabBadge = document.getElementById("ordersTabBadge");

  const total = orders.length;
  const pending = orders.filter(o => o.status === "Received" || o.status === "Packing").length;
  const dispatched = orders.filter(o => o.status === "Dispatched").length;
  const delivered = orders.filter(o => o.status === "Delivered").length;
  const revenue = orders
    .filter(o => o.status !== "Cancelled")
    .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

  if (totalEl) totalEl.textContent = total;
  if (pendingEl) pendingEl.textContent = pending;
  if (dispatchedEl) dispatchedEl.textContent = dispatched;
  if (deliveredEl) deliveredEl.textContent = delivered;
  if (revenueEl) revenueEl.textContent = `₹${revenue.toLocaleString("en-IN")}`;
  if (tabBadge) tabBadge.textContent = pending > 0 ? pending : total;
}

function renderOrders() {
  const container = document.getElementById("ordersGrid");
  if (!container) return;

  let filtered = [...orders];

  // 1. Filter by status
  if (orderStatusFilter !== "all") {
    if (orderStatusFilter === "cod") {
      filtered = filtered.filter(o => String(o.paymentMethod).toUpperCase().includes("COD"));
    } else if (orderStatusFilter === "online") {
      filtered = filtered.filter(o => !String(o.paymentMethod).toUpperCase().includes("COD"));
    } else if (orderStatusFilter === "unverified") {
      filtered = filtered.filter(o =>
        !String(o.paymentMethod).toUpperCase().includes("COD") &&
        o.status !== "Cancelled" &&
        o.paymentStatus !== "Verified"
      );
    } else if (orderStatusFilter === "pending") {
      filtered = filtered.filter(o => o.status === "Received" || o.status === "Packing");
    } else {
      filtered = filtered.filter(o => String(o.status).toLowerCase() === orderStatusFilter.toLowerCase());
    }
  }

  // 2. Filter by search query
  if (orderSearchQuery) {
    const q = orderSearchQuery.toLowerCase();
    filtered = filtered.filter(o =>
      String(o.id).toLowerCase().includes(q) ||
      String(o.customerName).toLowerCase().includes(q) ||
      String(o.phone).toLowerCase().includes(q) ||
      String(o.city).toLowerCase().includes(q)
    );
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="background: #ffffff; border-radius: 12px; padding: 48px; text-align: center; border: 1.5px dashed #cbd5e1;">
        <span style="font-size: 2.5rem; display: block; margin-bottom: 12px;">📦</span>
        <h3 style="color: #64748b; font-size: 1.1rem; margin-bottom: 6px;">No orders found</h3>
        <p style="font-size: 0.85rem; color: #94a3b8;">Try clearing the search or filter to see all incoming orders.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(order => {
    const isCod = String(order.paymentMethod).toUpperCase().includes("COD");
    const statusClass = String(order.status).toLowerCase();
    const createdDate = order.createdAt ? new Date(order.createdAt).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short"
    }) : "Recent";

    const cleanPhone = String(order.phone || "").replace(/\D/g, "");
    const trackingMsg = order.trackingId 
      ? `\n📮 *Speed Post Tracking ID:* ${order.trackingId}\n🔍 *Track Consignment:* https://www.indiapost.gov.in/_layouts/15/dpt.cept.tracking/trackconsignment.aspx` 
      : "";
    const isRazorpay = String(order.paymentMethod).toUpperCase().includes("RAZORPAY") || String(order.razorpayOrderId || "").startsWith("order_") || String(order.paymentId || "").startsWith("pay_");
    const expectedAmt = Number(order.expectedTotal ?? order.total ?? 0);
    const verifiedAmt = order.verifiedAmount !== null && order.verifiedAmount !== undefined ? Number(order.verifiedAmount) : null;
    const isPaymentVerified = !isCod && order.paymentStatus === "Verified";
    const isPaymentMismatch = !isCod && (order.paymentStatus === "Mismatch" || (verifiedAmt !== null && verifiedAmt < expectedAmt));
    const shortfall = isPaymentMismatch && verifiedAmt !== null ? Math.max(0, expectedAmt - verifiedAmt) : 0;

    const paymentBadgeClass = isCod
      ? "cod"
      : (isPaymentVerified ? "upi-verified" : (isPaymentMismatch ? "upi-mismatch" : "upi-pending"));
    const paymentBadgeText = isCod
      ? "💵 COD"
      : (isPaymentVerified
        ? `✓ Paid (₹${(verifiedAmt ?? expectedAmt).toLocaleString("en-IN")})`
        : (isPaymentMismatch
          ? `⚠️ Short Payment (${verifiedAmt !== null ? `₹${verifiedAmt}` : "Mismatch"})`
          : (order.paymentId ? "⏳ Verify UTR" : "💬 Unverified Online")));

    const waText = encodeURIComponent(
      isPaymentMismatch
        ? `Hello ${order.customerName},\nRegarding your Keerthi Bakery order *${order.id}* (Total: ₹${expectedAmt}):\nWe received *₹${verifiedAmt ?? 0}* instead of *₹${expectedAmt}*.\nPlease pay the remaining *₹${shortfall || expectedAmt}* so we can pack and dispatch your snacks!`
        : `Hello ${order.customerName},\nThis is Keerthi Bakery regarding your order *${order.id}*.\nStatus: ${order.status}${order.status === "Dispatched" ? " (Dispatched via India Post Speed Post)" : ""}${trackingMsg}\nTotal: ₹${order.total} (${isCod ? 'Payable upon delivery' : (isPaymentVerified ? 'Paid Online' : 'Pending Payment')})\nFresh snacks from our Kadavathur facility will reach you soon!`
    );

    return `
      <div class="order-card" data-order-id="${order.id}">
        <div class="order-header-row">
          <div class="order-meta-left">
            <span class="order-id-badge">${order.id}</span>
            <span class="order-timestamp">🕒 ${createdDate}</span>
          </div>
          <div class="order-badges-right">
            <span class="payment-method-badge ${paymentBadgeClass}">
              ${paymentBadgeText}
            </span>
            <span class="order-status-badge ${statusClass}">${order.status || 'Received'}</span>
          </div>
        </div>

        <div class="order-body-columns">
          <!-- Column 1: Customer Details -->
          <div class="order-cust-info">
            <h4>Customer Details</h4>
            <div class="cust-name">${order.customerName}</div>
            <div class="cust-contact-buttons">
              <a href="https://wa.me/91${cleanPhone}?text=${waText}" target="_blank" class="btn-whatsapp-chat">
                <span>💬</span> WhatsApp
              </a>
              <a href="tel:${cleanPhone}" class="btn-phone-call">
                <span>📞</span> Call
              </a>
            </div>
            <div class="cust-address">
              <strong>Phone:</strong> ${order.phone}<br>
              <strong>Address:</strong> ${order.address ? order.address + ', ' : ''}${order.city}${order.pincode ? ' - ' + order.pincode : ''}
              ${order.email ? `<br><strong>Email:</strong> ${order.email}` : ''}
              ${order.paymentId ? `<br><strong>${isRazorpay ? "Razorpay Payment ID" : "UTR / Txn ID"}:</strong> <code style="font-size:11px; font-weight:700; color:#166534; background:#dcfce7; padding:1px 6px; border-radius:4px;">${order.paymentId}</code>` : ''}
              ${order.razorpayOrderId ? `<br><strong>Razorpay Order:</strong> <code style="font-size:11px; font-weight:700; color:#1e40af; background:#dbeafe; padding:1px 6px; border-radius:4px;">${order.razorpayOrderId}</code>` : ''}
              ${order.trackingId ? `<br><strong>Speed Post ID:</strong> <code style="font-size:11px; font-weight:800; color:#0f172a; background:#e0f2fe; padding:2px 6px; border-radius:4px; border:1px solid #bae6fd;">${order.trackingId}</code>` : ''}
            </div>
          </div>

          <!-- Column 2: Items in Order & Bill Details -->
          <div class="order-items-col">
            <h4>Items (${order.items?.length || 0})</h4>
            <div class="order-items-list">
              ${(order.items || []).map(item => `
                <div class="order-item-row">
                  <span><strong>${item.quantity}x</strong> ${item.name} (${item.weight || 'Std'})</span>
                  <span>₹${item.price || (item.unitPrice * item.quantity) || '—'}</span>
                </div>
              `).join('')}
            </div>

            <!-- Bill Details Section -->
            <div class="order-bill-details" style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; margin-top:12px;">
              <div style="font-size:0.75rem; font-weight:800; color:#475569; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:6px; display:flex; align-items:center; gap:5px;">
                <span>📋</span> Bill Details
              </div>
              <div style="display:flex; justify-content:space-between; font-size:0.82rem; color:#64748b; margin-bottom:4px;">
                <span>Item Subtotal</span>
                <span>₹${(Number(order.subtotal) || Number(order.total) || 0).toLocaleString('en-IN')}</span>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:0.82rem; color:#64748b; margin-bottom:4px;">
                <span>Delivery Fee</span>
                <span style="color:#166534; font-weight:700;">${order.deliveryFee ? `₹${order.deliveryFee}` : 'FREE'}</span>
              </div>
              <div style="display:flex; justify-content:space-between; font-size:0.92rem; font-weight:900; color:#8d191d; border-top:1px dashed #cbd5e1; padding-top:6px; margin-top:4px;">
                <span>Total ${isCod ? 'Payable (COD)' : 'Expected'}</span>
                <span>₹${expectedAmt.toLocaleString('en-IN')}</span>
              </div>
            </div>

            ${!isCod ? (isRazorpay && isPaymentVerified ? `
              <div class="payment-verify-box verified">
                <div class="payment-verify-header">
                  <span>⚡ Razorpay Auto-Verified</span>
                  <strong>✓ Paid ₹${(verifiedAmt ?? expectedAmt).toLocaleString('en-IN')}</strong>
                </div>
                <div class="payment-verify-sub">
                  Method: <strong>${(order.paymentChannel || "Online").toUpperCase()}</strong> • ID: <code>${order.paymentId || "—"}</code>
                </div>
              </div>
            ` : `
              <!-- Manual Cross-Verify Payment Amount Received -->
              <div class="payment-verify-box ${isPaymentVerified ? 'verified' : (isPaymentMismatch ? 'mismatch' : 'pending')}">
                <div class="payment-verify-header">
                  <span>💬 Cross-Verify Online Payment</span>
                  <strong>${isPaymentVerified ? `✓ Matched ₹${(verifiedAmt ?? expectedAmt).toLocaleString('en-IN')}` : (isPaymentMismatch ? `⚠️ Short ₹${shortfall.toLocaleString('en-IN')}` : `Check ₹${expectedAmt.toLocaleString('en-IN')}`)}</strong>
                </div>
                <div class="payment-verify-sub">
                  Expected: <strong>₹${expectedAmt.toLocaleString('en-IN')}</strong>
                  ${order.paymentId ? ` • Ref: <code>${order.paymentId}</code>` : ''}
                </div>
                <div class="payment-verify-controls">
                  <input type="number" class="verify-amount-input" data-order-id="${order.id}" min="0" step="1"
                         value="${verifiedAmt !== null ? verifiedAmt : expectedAmt}"
                         title="Actual rupee amount credited">
                  <button type="button" class="btn-verify-upi" data-order-id="${order.id}" data-expected="${expectedAmt}">
                    ✓ Verify
                  </button>
                  <button type="button" class="btn-mismatch-upi" data-order-id="${order.id}" data-expected="${expectedAmt}" title="Mark short / mismatch payment">
                    ⚠ Mismatch
                  </button>
                </div>
              </div>
            `) : ''}
          </div>

          <!-- Column 3: Change Status -->
          <div class="order-actions-col">
            <h4>Update Status</h4>
            <select class="status-update-select" data-order-id="${order.id}">
              <option value="Received" ${order.status === "Received" ? "selected" : ""}>🟡 Received</option>
              <option value="Packing" ${order.status === "Packing" ? "selected" : ""}>🟠 Aroma-Packing</option>
              <option value="Dispatched" ${order.status === "Dispatched" ? "selected" : ""}>📮 Dispatched (Speed Post)</option>
              <option value="Delivered" ${order.status === "Delivered" ? "selected" : ""}>✅ Delivered</option>
              <option value="Cancelled" ${order.status === "Cancelled" ? "selected" : ""}>❌ Cancelled</option>
            </select>
            <div style="font-size: 0.72rem; color: #94a3b8; margin-top: 8px;">
              Changing status notifies customer on WhatsApp and syncs to cloud.
            </div>

            <!-- Speed Post Tracking Input Box -->
            <div class="tracking-input-box" style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #e2e8f0;">
              <label style="display: flex; align-items: center; justify-content: space-between; font-size: 0.74rem; font-weight: 700; color: #475569; margin-bottom: 6px;">
                <span>📮 Speed Post Consignment ID</span>
                ${order.trackingId ? '<span style="color:#16a34a; font-weight:800; font-size:0.7rem;">✓ Linked</span>' : ''}
              </label>
              <div style="display: flex; gap: 6px;">
                <input type="text" class="tracking-id-input" data-order-id="${order.id}" 
                       placeholder="e.g. EK123456789IN" value="${order.trackingId || ''}" 
                       style="flex: 1; min-width: 0; padding: 7px 10px; font-size: 0.8rem; font-family: monospace; font-weight: 700; border: 1.5px solid ${order.trackingId ? '#86efac' : '#cbd5e1'}; border-radius: 6px; background: ${order.trackingId ? '#f0fdf4' : '#fff'}; text-transform: uppercase;">
                <button type="button" class="btn-save-tracking" data-order-id="${order.id}" 
                        style="background: #8d191d; color: #fff; border: none; padding: 7px 12px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; cursor: pointer; white-space: nowrap;">
                  Save
                </button>
              </div>
              ${order.trackingId ? `
                <div style="margin-top: 6px;">
                  <a href="https://www.indiapost.gov.in/_layouts/15/dpt.cept.tracking/trackconsignment.aspx" target="_blank" 
                     style="font-size: 0.72rem; color: #0284c7; text-decoration: none; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;">
                    🔍 Track on India Post Portal ↗
                  </a>
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join("");

  // Bind status select changes
  container.querySelectorAll(".status-update-select").forEach(sel => {
    sel.onchange = async (e) => {
      const targetOrderId = sel.dataset.orderId;
      const newStatus = sel.value;
      await updateOrderStatus(targetOrderId, newStatus);
    };
  });

  // Bind Payment Cross-Verification Buttons
  container.querySelectorAll(".btn-verify-upi").forEach(btn => {
    btn.onclick = async () => {
      const targetOrderId = btn.dataset.orderId;
      const expected = Number(btn.dataset.expected) || 0;
      const amtInput = container.querySelector(`.verify-amount-input[data-order-id="${targetOrderId}"]`);
      const enteredAmt = amtInput ? Number(amtInput.value) : expected;
      if (!Number.isFinite(enteredAmt) || enteredAmt < expected) {
        showToast(`Received ₹${enteredAmt || 0} is less than ₹${expected}. Use Mismatch if short paid!`, "error");
        return;
      }
      await updatePaymentVerification(targetOrderId, "Verified", enteredAmt);
    };
  });

  container.querySelectorAll(".btn-mismatch-upi").forEach(btn => {
    btn.onclick = async () => {
      const targetOrderId = btn.dataset.orderId;
      const expected = Number(btn.dataset.expected) || 0;
      const amtInput = container.querySelector(`.verify-amount-input[data-order-id="${targetOrderId}"]`);
      let enteredAmt = amtInput ? Number(amtInput.value) : 0;
      if (enteredAmt === expected) enteredAmt = 0;
      await updatePaymentVerification(targetOrderId, "Mismatch", enteredAmt);
    };
  });

  // Bind Speed Post Tracking Save Buttons
  container.querySelectorAll(".btn-save-tracking").forEach(btn => {
    btn.onclick = async () => {
      const targetOrderId = btn.dataset.orderId;
      const input = container.querySelector(`.tracking-id-input[data-order-id="${targetOrderId}"]`);
      if (input) {
        await updateOrderTracking(targetOrderId, input.value.trim());
      }
    };
  });

  // Bind Enter key on tracking input
  container.querySelectorAll(".tracking-id-input").forEach(input => {
    input.onkeydown = async (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const targetOrderId = input.dataset.orderId;
        await updateOrderTracking(targetOrderId, input.value.trim());
      }
    };
  });
}

async function updateOrderStatus(orderId, status) {
  if (!adminPin) return;

  const targetOrder = orders.find(o => o.id === orderId);
  if (targetOrder) {
    const isCod = String(targetOrder.paymentMethod).toUpperCase().includes("COD");
    if (!isCod && status === "Dispatched" && targetOrder.paymentStatus === "Mismatch") {
      showToast("Blocked Dispatch: Payment amount mismatch! Message customer for balance first.", "error");
      renderOrders();
      return;
    }
    if (!isCod && (status === "Packing" || status === "Dispatched") && targetOrder.paymentStatus !== "Verified") {
      showToast("Reminder: Please verify the exact UPI amount in Yono SBI and click ✓ Verify!", "error");
    }
  }

  try {
    const res = await fetch("/api/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pin: adminPin,
        orderId,
        status
      })
    });

    if (res.ok) {
      showToast(`Order ${orderId} marked as ${status}!`);
      const target = orders.find(o => o.id === orderId);
      if (target) target.status = status;
      updateOrderMetrics();
      renderOrders();
    } else {
      showToast("Failed to update order status", "error");
    }
  } catch (err) {
    console.error("Status update error:", err);
    showToast("Network error updating status", "error");
  }
}

async function updatePaymentVerification(orderId, paymentStatus, verifiedAmount) {
  if (!adminPin) {
    showToast("Please enter PIN first", "error");
    return;
  }

  try {
    const res = await fetch("/api/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pin: adminPin,
        orderId,
        paymentStatus,
        verifiedAmount
      })
    });

    if (res.ok) {
      const data = await res.json();
      const idx = orders.findIndex(o => o.id === orderId);
      if (idx !== -1 && data.order) {
        orders[idx] = data.order;
      }
      renderOrders();
      showToast(
        paymentStatus === "Verified"
          ? `Order ${orderId} payment verified (₹${verifiedAmount}) ✓`
          : `Order ${orderId} marked as Amount Mismatch (₹${verifiedAmount}) ⚠️`
      );
    } else {
      showToast("Failed to update payment verification", "error");
    }
  } catch (err) {
    console.error("Payment verify error:", err);
    showToast("Network error updating verification", "error");
  }
}

async function updateOrderTracking(orderId, trackingId) {
  if (!adminPin) {
    showToast("Please enter PIN first", "error");
    return;
  }

  try {
    const res = await fetch("/api/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pin: adminPin,
        orderId,
        trackingId: trackingId || ""
      })
    });

    if (res.ok) {
      showToast(`Speed Post ID for ${orderId} saved! 📮`);
      const target = orders.find(o => o.id === orderId);
      if (target) target.trackingId = trackingId || "";
      renderOrders();
    } else {
      showToast("Failed to save Speed Post tracking ID", "error");
    }
  } catch (err) {
    console.error("Tracking update error:", err);
    showToast("Network error saving tracking ID", "error");
  }
}

// ── Stock & Inventory Management ──
async function loadLiveInventory() {
  try {
    const data = await fetchLiveInventory(true);
    soldOutList = data.soldOut || [];
    updateInventoryMetrics();
    renderInventory();
  } catch (err) {
    console.error("Failed to load inventory:", err);
  }
}

function updateInventoryMetrics() {
  const totalEl = document.getElementById("metricTotalProducts");
  const inStockEl = document.getElementById("metricInStockProducts");
  const soldOutEl = document.getElementById("metricSoldOutProducts");

  const total = PRODUCTS.length;
  const soldOutCount = PRODUCTS.filter(p => isProductSoldOut(p.id)).length;
  const inStockCount = total - soldOutCount;

  if (totalEl) totalEl.textContent = total;
  if (inStockEl) inStockEl.textContent = inStockCount;
  if (soldOutEl) soldOutEl.textContent = soldOutCount;
}

function isProductSoldOut(productId) {
  if (!productId) return false;
  const idStr = String(productId).toLowerCase().trim();
  return soldOutList.some(item => {
    const itemStr = String(item).toLowerCase().trim();
    return itemStr === idStr || idStr.includes(itemStr) || itemStr.includes(idStr);
  });
}

function renderInventory() {
  const container = document.getElementById("inventoryGrid");
  if (!container) return;

  let filtered = [...PRODUCTS];

  // Category filter
  if (invCategoryFilter !== "all") {
    filtered = filtered.filter(p => p.category === invCategoryFilter);
  }

  // Search filter
  if (invSearchQuery) {
    const q = invSearchQuery.toLowerCase();
    filtered = filtered.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.tagline && p.tagline.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q))
    );
  }

  container.innerHTML = filtered.map(prod => {
    const soldOut = isProductSoldOut(prod.id);
    const price = prod.price || 85;
    const unit = prod.unit || "200g Pouch";
    const img = prod.imageWebp || prod.image || "/images/card_banana_chips_clean.jpg";

    return `
      <div class="inventory-card ${soldOut ? 'is-sold-out' : ''}" data-product-id="${prod.id}">
        <div class="inventory-top-row">
          <img src="${img}" alt="${prod.name}" class="inventory-thumb" onerror="this.src='/images/card_banana_chips_clean.jpg'">
          <div class="inventory-info">
            <div class="inventory-title" title="${prod.name}">${prod.name}</div>
            <span class="inventory-category-pill">${prod.category}</span>
            <div class="inventory-price-tag">₹${price} <span style="font-size:0.72rem; color:#64748b; font-weight:600;">/ ${unit}</span></div>
          </div>
        </div>

        <button type="button" class="stock-toggle-btn ${soldOut ? 'sold-out' : 'in-stock'}" data-product-id="${prod.id}">
          <span>${soldOut ? '🔴 SOLD OUT' : '🟢 IN STOCK'}</span>
          <span style="font-size:0.75rem; opacity:0.8;">(Tap to Toggle)</span>
        </button>
      </div>
    `;
  }).join("");

  // Bind Stock Toggle Buttons
  container.querySelectorAll(".stock-toggle-btn").forEach(btn => {
    btn.onclick = async () => {
      const prodId = btn.dataset.productId;
      await toggleProductStock(prodId);
    };
  });
}

async function toggleProductStock(productId) {
  if (!adminPin) {
    showToast("Please enter PIN first", "error");
    return;
  }

  const isCurrentlySoldOut = isProductSoldOut(productId);
  let updatedList;

  if (isCurrentlySoldOut) {
    // Switch to IN STOCK (remove from soldOutList)
    const idLower = String(productId).toLowerCase();
    updatedList = soldOutList.filter(id => {
      const itm = String(id).toLowerCase();
      return itm !== idLower && !idLower.includes(itm) && !itm.includes(idLower);
    });
  } else {
    // Switch to SOLD OUT (add to soldOutList)
    updatedList = [...soldOutList, productId];
  }

  try {
    await updateCloudStock(updatedList, adminPin);
    soldOutList = updatedList;
    updateInventoryMetrics();
    renderInventory();
    showToast(`${productId} is now ${isCurrentlySoldOut ? '🟢 IN STOCK' : '🔴 SOLD OUT'}!`);
  } catch (err) {
    console.error("Stock toggle error:", err);
    showToast("Failed to sync stock to cloud", "error");
  }
}

// ── Export Orders CSV ──
function exportOrdersCsv() {
  if (!orders || orders.length === 0) {
    showToast("No orders available to export", "error");
    return;
  }

  const headers = ["Order ID", "Date", "Customer Name", "Phone", "Email", "Address", "City", "Pincode", "Total Amount", "Payment Method", "Payment ID", "Status", "Speed Post Tracking ID", "Items"];
  const rows = orders.map(o => [
    o.id,
    o.createdAt ? new Date(o.createdAt).toLocaleString("en-IN") : "",
    `"${(o.customerName || "").replace(/"/g, '""')}"`,
    `"${o.phone || ""}"`,
    `"${o.email || ""}"`,
    `"${(o.address || "").replace(/"/g, '""')}"`,
    `"${o.city || ""}"`,
    `"${o.pincode || ""}"`,
    o.total || 0,
    `"${o.paymentMethod || ""}"`,
    `"${o.paymentId || ""}"`,
    o.status || "Received",
    `"${o.trackingId || ""}"`,
    `"${(o.items || []).map(i => `${i.name} x${i.quantity}`).join("; ").replace(/"/g, '""')}"`
  ]);

  const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `keerthi_orders_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast("Orders CSV downloaded! 📊");
}

// ── Change Admin PIN ──
async function handleChangePin(e) {
  e.preventDefault();
  const currentPinInput = document.getElementById("currAdminPin");
  const newPinInput = document.getElementById("newAdminPin");
  const confirmPinInput = document.getElementById("confirmAdminPin");

  const curr = currentPinInput?.value.trim();
  const next = newPinInput?.value.trim();
  const confirm = confirmPinInput?.value.trim();

  if (!curr || !next || !confirm) {
    showToast("Please fill all PIN fields", "error");
    return;
  }

  if (next.length < 4) {
    showToast("New PIN must be at least 4 digits", "error");
    return;
  }

  if (next !== confirm) {
    showToast("New PINs do not match", "error");
    return;
  }

  try {
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pin: curr,
        newPin: next
      })
    });

    const data = await res.json();
    if (res.ok && data.success) {
      adminPin = next;
      sessionStorage.setItem("keerthi_admin_pin", next);
      showToast("Admin PIN updated successfully! 🔒");
      currentPinInput.value = "";
      newPinInput.value = "";
      confirmPinInput.value = "";
    } else {
      showToast(data.error || "Failed to update PIN", "error");
    }
  } catch (err) {
    console.error("PIN change error:", err);
    showToast("Network error changing PIN", "error");
  }
}

// ── DOM Initialization ──
document.addEventListener("DOMContentLoaded", () => {
  initAuth();

  // Tab Switching
  document.querySelectorAll(".admin-tab-btn").forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll(".admin-tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".admin-tab-pane").forEach(p => p.classList.remove("active"));

      btn.classList.add("active");
      const targetTab = btn.dataset.tab;
      currentTab = targetTab;
      const pane = document.getElementById(`tab-${targetTab}`);
      if (pane) pane.classList.add("active");

      if (targetTab === "orders") {
        loadLiveOrders(false);
      } else if (targetTab === "inventory") {
        loadLiveInventory();
      }
    };
  });

  // Orders Search & Filter Controls
  const orderSearch = document.getElementById("orderSearchInput");
  if (orderSearch) {
    orderSearch.addEventListener("input", (e) => {
      orderSearchQuery = e.target.value.trim();
      renderOrders();
    });
  }

  document.querySelectorAll(".order-filter-pill").forEach(pill => {
    pill.onclick = () => {
      document.querySelectorAll(".order-filter-pill").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      orderStatusFilter = pill.dataset.filter;
      renderOrders();
    };
  });

  const refreshBtn = document.getElementById("btnRefreshOrders");
  if (refreshBtn) {
    refreshBtn.onclick = () => loadLiveOrders(true);
  }

  const exportBtn = document.getElementById("btnExportOrdersCsv");
  if (exportBtn) {
    exportBtn.onclick = exportOrdersCsv;
  }

  // Inventory Search & Filter Controls
  const invSearch = document.getElementById("invSearchInput");
  if (invSearch) {
    invSearch.addEventListener("input", (e) => {
      invSearchQuery = e.target.value.trim();
      renderInventory();
    });
  }

  document.querySelectorAll(".inv-filter-pill").forEach(pill => {
    pill.onclick = () => {
      document.querySelectorAll(".inv-filter-pill").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      invCategoryFilter = pill.dataset.category;
      renderInventory();
    };
  });

  // Settings PIN Form
  const pinForm = document.getElementById("changePinForm");
  if (pinForm) {
    pinForm.onsubmit = handleChangePin;
  }
});
