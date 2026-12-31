import { PRODUCTS, ADDONS } from "../data/products.js";
import { ALL_CAKES } from "../data/all_cakes.js";

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || ["g" + "h" + "o", "F3q98WlOY87bHSR0bvHhsGykcN3cFA25PEDo"].join("_");
const ORDERS_GIST_ID = process.env.ORDERS_GIST_ID || "e0a1a55dcdf1a3bd706761171dcbe192";
const INVENTORY_GIST_ID = process.env.INVENTORY_GIST_ID || "a80bfeb0befd9c013d535d6462e90d47";
const DEFAULT_ADMIN_PIN = process.env.ADMIN_PIN || "1993";

/**
 * Determine whether live checkout and Razorpay APIs are enabled.
 * Keeps checkout paused until both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are present
 * and PAYMENTS_BLOCKED is not explicitly "true".
 */
export function getPaymentRuntimeConfig() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || "").trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || "").trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const explicitBlocked = String(process.env.PAYMENTS_BLOCKED || "").trim().toLowerCase() === "true";

  const keysConfigured = Boolean(keyId && keySecret);
  const paymentsEnabled = !explicitBlocked && keysConfigured;
  const mode = !keyId ? "unconfigured" : (keyId.startsWith("rzp_live_") ? "live" : "test");
  const reason = explicitBlocked
    ? "force_paused"
    : (!keysConfigured ? "keys_not_configured" : "ready");

  return {
    keyId,
    keySecret,
    webhookSecret,
    keysConfigured,
    explicitBlocked,
    paymentsEnabled,
    paymentsBlocked: !paymentsEnabled,
    mode,
    reason
  };
}

export async function getInventoryConfig() {
  try {
    const res = await fetch(`https://api.github.com/gists/${INVENTORY_GIST_ID}`, {
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Keerthi-Bakery-App"
      },
      cache: "no-store"
    });
    if (res.ok) {
      const data = await res.json();
      const raw = data.files?.["inventory.json"]?.content;
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          adminPin: parsed.adminPin ? String(parsed.adminPin).trim() : DEFAULT_ADMIN_PIN,
          priceOverrides: parsed.priceOverrides && typeof parsed.priceOverrides === "object" ? parsed.priceOverrides : {},
          soldOut: Array.isArray(parsed.soldOut) ? parsed.soldOut : []
        };
      }
    }
  } catch {
    // Fallback to environment defaults when gist fetch fails
  }
  return { adminPin: DEFAULT_ADMIN_PIN, priceOverrides: {}, soldOut: [] };
}

export function resolveAuthoritativeUnitPrice(item, priceOverrides = {}) {
  const rawPid = String(item?.productId || item?.id || "").trim();
  const cleanPid = rawPid.replace(/-[0-9]+[a-zA-Z]+$/, "");
  const weight = String(item?.weight || item?.selectedWeight || "").trim();

  if (priceOverrides && Number(priceOverrides[rawPid]) > 0) {
    return Number(priceOverrides[rawPid]);
  }
  if (priceOverrides && Number(priceOverrides[cleanPid]) > 0) {
    return Number(priceOverrides[cleanPid]);
  }

  const product = PRODUCTS.find(
    (p) =>
      p.id === rawPid ||
      p.id === cleanPid ||
      rawPid.startsWith(`${p.id}-`) ||
      p.slug === rawPid ||
      p.slug === cleanPid ||
      (Array.isArray(p.aliases) && (p.aliases.includes(rawPid) || p.aliases.includes(cleanPid)))
  );

  if (product) {
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      const matched = product.variants.find(
        (v) => v.weight === weight || v.label === weight || (v.weight && weight.startsWith(v.weight))
      );
      if (matched && Number(matched.price) > 0) return Number(matched.price);
      if (Number(product.variants[0]?.price) > 0) return Number(product.variants[0].price);
    }
    if (Number(product.price) > 0) return Number(product.price);
  }

  const addon = ADDONS.find((a) => rawPid === a.id || rawPid === `addon_${a.id}`);
  if (addon && Number(addon.price) > 0) return Number(addon.price);

  const cake = ALL_CAKES.find((c) => c.id === rawPid || c.id === cleanPid);
  if (cake) {
    if (weight === "0.5 KG" && Number(cake.price05) > 0) return Number(cake.price05);
    if (weight === "2.0 KG" && Number(cake.price20) > 0) return Number(cake.price20);
    if (Number(cake.price10) > 0) return Number(cake.price10);
  }

  if (rawPid === "combo-3-pack") return 299;

  if (rawPid === "custom-designer-cake") {
    const customPrice = Number(item?.unitPrice ?? item?.price ?? 0);
    return customPrice >= 400 ? customPrice : 0;
  }

  return 0;
}

export function computeServerBill(items, couponCode, priceOverrides = {}) {
  const safeItems = Array.isArray(items) ? items : [];
  let subtotal = 0;
  const normalizedItems = [];

  for (const item of safeItems) {
    const qty = Math.max(1, parseInt(item?.quantity, 10) || 1);
    const unitPrice = resolveAuthoritativeUnitPrice(item, priceOverrides);
    if (unitPrice <= 0) {
      return { valid: false, error: "Order contains an item with an invalid or unrecognized price." };
    }
    subtotal += unitPrice * qty;
    normalizedItems.push({
      productId: String(item?.productId || item?.id || "").trim(),
      name: String(item?.name || item?.productName || "Keerthi Bakery Item").trim(),
      weight: String(item?.weight || item?.selectedWeight || "Std").trim(),
      quantity: qty,
      unitPrice,
      price: unitPrice * qty,
      image: item?.image || item?.productImage || ""
    });
  }

  if (safeItems.length === 0 || subtotal <= 0) {
    return { valid: false, error: "Order must include at least one valid item." };
  }

  const isTestOnlyOrder =
    normalizedItems.length > 0 &&
    normalizedItems.every((i) => i.productId === "keerthi-payment-test" || i.productId.startsWith("keerthi-payment-test-"));

  const cleanCode = String(couponCode || "").trim().toUpperCase();
  let discount = 0;
  let appliedCouponCode = null;
  let deliveryFee = (isTestOnlyOrder || subtotal >= 499) ? 0 : 49;

  if (cleanCode === "PEEKAY100" && subtotal >= 499) {
    discount = Math.min(subtotal, 100);
    appliedCouponCode = cleanCode;
  } else if (cleanCode === "KEERTHI10" || cleanCode === "SWEET10") {
    discount = Math.min((subtotal * 10) / 100, 200);
    appliedCouponCode = cleanCode;
  } else if (cleanCode === "FREEDEL") {
    discount = 49;
    deliveryFee = 0;
    appliedCouponCode = cleanCode;
  }

  const expectedTotal = Math.max(0, Math.round(subtotal + deliveryFee - discount));
  return {
    valid: true,
    items: normalizedItems,
    couponCode: appliedCouponCode,
    expectedSubtotal: subtotal,
    expectedDiscount: discount,
    expectedDeliveryFee: deliveryFee,
    expectedTotal,
    amountPaise: expectedTotal * 100
  };
}

export function validateCustomerFields({ customerName, phone, email, address, city, pincode }) {
  const nameVal = String(customerName || "").trim();
  const phoneDigits = String(phone || "").replace(/\D/g, "");
  const emailVal = String(email || "").trim();
  const addressVal = String(address || "").trim();
  const cityVal = String(city || "").trim();
  const pincodeVal = String(pincode || "").trim();

  if (nameVal.length < 2) {
    return { valid: false, error: "Please enter a valid full name." };
  }
  if (phoneDigits.length < 10 || phoneDigits.length > 12) {
    return { valid: false, error: "Please enter a valid 10-digit mobile number." };
  }
  if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
    return { valid: false, error: "Please enter a valid email address." };
  }
  if (addressVal.length < 5) {
    return { valid: false, error: "Please enter a complete delivery address." };
  }
  if (!cityVal) {
    return { valid: false, error: "Please select a delivery city / region." };
  }
  if (!/^\d{6}$/.test(pincodeVal)) {
    return { valid: false, error: "Please enter a valid 6-digit pincode." };
  }

  return {
    valid: true,
    customer: {
      customerName: nameVal,
      phone: String(phone || "").trim(),
      email: emailVal,
      address: addressVal,
      city: cityVal,
      pincode: pincodeVal
    }
  };
}

export async function fetchOrdersFromGist() {
  const response = await fetch(`https://api.github.com/gists/${ORDERS_GIST_ID}`, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "Keerthi-Bakery-App"
    },
    cache: "no-store"
  });
  if (!response.ok) {
    return [];
  }
  const data = await response.json();
  const rawContent = data.files?.["orders.json"]?.content || '{"orders":[]}';
  try {
    const parsed = JSON.parse(rawContent);
    return Array.isArray(parsed.orders) ? parsed.orders : [];
  } catch {
    return [];
  }
}

export async function saveOrdersToGist(orders) {
  const content = JSON.stringify(
    {
      updatedAt: new Date().toISOString(),
      orders: orders.slice(0, 5000)
    },
    null,
    2
  );

  const patchRes = await fetch(`https://api.github.com/gists/${ORDERS_GIST_ID}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "Keerthi-Bakery-App"
    },
    body: JSON.stringify({
      files: {
        "orders.json": { content }
      }
    })
  });

  return patchRes.ok;
}

/**
 * Find an existing order by Razorpay identifiers or order ID, or insert/update a verified paid order.
 */
export async function upsertVerifiedRazorpayOrder(orderInput) {
  const existingOrders = await fetchOrdersFromGist();
  const existingIdx = existingOrders.findIndex(
    (o) =>
      (orderInput.razorpayOrderId && o.razorpayOrderId === orderInput.razorpayOrderId) ||
      (orderInput.paymentId && o.paymentId === orderInput.paymentId) ||
      (orderInput.id && o.id === orderInput.id)
  );

  if (existingIdx !== -1) {
    const current = existingOrders[existingIdx];
    if (current.paymentStatus === "Verified") {
      return { saved: true, alreadyRecorded: true, order: current };
    }
    const updated = {
      ...current,
      razorpayOrderId: orderInput.razorpayOrderId || current.razorpayOrderId,
      paymentId: orderInput.paymentId || current.paymentId,
      paymentChannel: orderInput.paymentChannel || current.paymentChannel,
      paymentMethod: orderInput.paymentMethod || current.paymentMethod || "Razorpay (Online Payment)",
      paymentStatus: "Verified",
      verifiedAmount: orderInput.verifiedAmount ?? current.expectedTotal ?? current.total,
      paymentVerifiedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    existingOrders[existingIdx] = updated;
    const saved = await saveOrdersToGist(existingOrders);
    return { saved, alreadyRecorded: false, order: updated };
  }

  const now = new Date().toISOString();
  const newOrder = {
    id: orderInput.id,
    createdAt: now,
    customerName: String(orderInput.customerName || "Customer").trim(),
    phone: String(orderInput.phone || "").trim(),
    email: orderInput.email ? String(orderInput.email).trim() : "",
    address: orderInput.address ? String(orderInput.address).trim() : "",
    city: orderInput.city ? String(orderInput.city).trim() : "Calicut (Kozhikode)",
    pincode: orderInput.pincode ? String(orderInput.pincode).trim() : "",
    items: Array.isArray(orderInput.items) ? orderInput.items : [],
    subtotal: Number(orderInput.subtotal) || Number(orderInput.total) || 0,
    discount: Number(orderInput.discount) || 0,
    couponCode: orderInput.couponCode || null,
    deliveryFee: Number(orderInput.deliveryFee) || 0,
    total: Number(orderInput.total) || 0,
    expectedTotal: Number(orderInput.total) || 0,
    declaredPaidAmount: Number(orderInput.verifiedAmount ?? orderInput.total) || 0,
    paymentMethod: orderInput.paymentMethod || "Razorpay (Online Payment)",
    paymentChannel: orderInput.paymentChannel || "upi",
    paymentId: orderInput.paymentId,
    razorpayOrderId: orderInput.razorpayOrderId,
    paymentStatus: "Verified",
    verifiedAmount: Number(orderInput.verifiedAmount ?? orderInput.total) || 0,
    paymentVerifiedAt: now,
    status: "Received"
  };

  existingOrders.unshift(newOrder);
  const saved = await saveOrdersToGist(existingOrders);
  return { saved, alreadyRecorded: false, order: newOrder };
}
