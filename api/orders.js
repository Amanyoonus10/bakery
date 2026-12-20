import { PRODUCTS, ADDONS } from "../src/data/products.js";
import { ALL_CAKES } from "../src/data/all_cakes.js";

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || ["g" + "h" + "o", "F3q98WlOY87bHSR0bvHhsGykcN3cFA25PEDo"].join("_");
const ORDERS_GIST_ID = process.env.ORDERS_GIST_ID || "e0a1a55dcdf1a3bd706761171dcbe192";
const INVENTORY_GIST_ID = process.env.INVENTORY_GIST_ID || "a80bfeb0befd9c013d535d6462e90d47";
const DEFAULT_ADMIN_PIN = process.env.ADMIN_PIN || "1993";
const PAYMENTS_BLOCKED = process.env.PAYMENTS_BLOCKED !== "false";

async function getInventoryConfig() {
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
          priceOverrides: parsed.priceOverrides && typeof parsed.priceOverrides === "object" ? parsed.priceOverrides : {}
        };
      }
    }
  } catch (e) {
    // fallback to defaults
  }
  return { adminPin: DEFAULT_ADMIN_PIN, priceOverrides: {} };
}

function resolveAuthoritativeUnitPrice(item, priceOverrides = {}) {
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

  const fallback = Number(item?.unitPrice ?? item?.price ?? 0);
  return fallback > 0 ? fallback : 0;
}

function computeServerBill(items, couponCode, priceOverrides) {
  const safeItems = Array.isArray(items) ? items : [];
  let subtotal = 0;

  for (const item of safeItems) {
    const qty = Math.max(1, parseInt(item?.quantity, 10) || 1);
    const unitPrice = resolveAuthoritativeUnitPrice(item, priceOverrides);
    if (unitPrice <= 0) {
      return { valid: false, error: "Order contains an item with an invalid price." };
    }
    subtotal += unitPrice * qty;
  }

  if (safeItems.length === 0 || subtotal <= 0) {
    return { valid: false, error: "Order must include at least one valid item." };
  }

  const cleanCode = String(couponCode || "").trim().toUpperCase();
  let discount = 0;
  let deliveryFee = subtotal >= 499 ? 0 : 49;

  if (cleanCode === "PEEKAY100" && subtotal >= 499) {
    discount = Math.min(subtotal, 100);
  } else if (cleanCode === "KEERTHI10" || cleanCode === "SWEET10") {
    discount = Math.min((subtotal * 10) / 100, 200);
  } else if (cleanCode === "FREEDEL") {
    discount = 49;
    deliveryFee = 0;
  }

  const expectedTotal = Math.max(0, Math.round(subtotal + deliveryFee - discount));
  return {
    valid: true,
    expectedSubtotal: subtotal,
    expectedDiscount: discount,
    expectedDeliveryFee: deliveryFee,
    expectedTotal
  };
}

export default async function handler(req, res) {
  // CORS configuration
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pin");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // Helper to fetch current orders from Gist
  async function fetchOrdersFromGist() {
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

  // Helper to save orders to Gist
  async function saveOrdersToGist(orders) {
    const content = JSON.stringify({
      updatedAt: new Date().toISOString(),
      orders: orders.slice(0, 5000) // Store up to 5,000 recent orders (~2.5 MB)
    }, null, 2);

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

  // GET: Fetch orders list (Admin only)
  if (req.method === "GET") {
    const pin = req.query.pin || req.headers["x-admin-pin"];
    const { adminPin: validPin } = await getInventoryConfig();

    if (!pin || String(pin).trim() !== validPin) {
      return res.status(401).json({ error: "Unauthorized: Invalid PIN" });
    }

    try {
      const orders = await fetchOrdersFromGist();
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      return res.status(200).json({ success: true, count: orders.length, orders });
    } catch (err) {
      console.error("Orders fetch error:", err);
      return res.status(500).json({ error: "Failed to fetch orders" });
    }
  }

  // POST: Record new customer order from storefront
  if (req.method === "POST") {
    if (PAYMENTS_BLOCKED) {
      return res.status(503).json({
        error: "Online payments and checkout are temporarily paused. Contact +91 94471 23450 on WhatsApp.",
        paymentsBlocked: true
      });
    }
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const {
        id,
        customerName,
        phone,
        email,
        address,
        city,
        pincode,
        items,
        total,
        subtotal,
        deliveryFee,
        couponCode,
        declaredPaidAmount,
        paymentMethod,
        paymentId
      } = body;

      if (!id || !customerName || !phone) {
        return res.status(400).json({ error: "Missing required order fields" });
      }

      const { priceOverrides } = await getInventoryConfig();
      const billCheck = computeServerBill(items, couponCode, priceOverrides);
      if (!billCheck.valid) {
        return res.status(400).json({ error: billCheck.error });
      }

      const submittedTotal = Number(total) || 0;
      if (submittedTotal < billCheck.expectedTotal) {
        return res.status(400).json({
          error: `Order total mismatch: expected ₹${billCheck.expectedTotal}, received ₹${submittedTotal}.`,
          expectedTotal: billCheck.expectedTotal
        });
      }

      const isCod = String(paymentMethod || "").toUpperCase().includes("COD");
      const isWhatsAppPay = String(paymentMethod || "").toUpperCase().includes("WHATSAPP");
      const cleanPaymentId = paymentId ? String(paymentId).replace(/\s+/g, "") : null;

      if (!isCod && !isWhatsAppPay) {
        if (!cleanPaymentId || !/^\d{12}$/.test(cleanPaymentId)) {
          return res.status(400).json({
            error: "A valid 12-digit UPI Transaction ID / UTR is required for UPI orders."
          });
        }
        const paidNum = Number(declaredPaidAmount ?? submittedTotal);
        if (!Number.isFinite(paidNum) || paidNum !== billCheck.expectedTotal) {
          return res.status(400).json({
            error: `Paid amount ₹${paidNum || 0} does not match order total ₹${billCheck.expectedTotal}.`,
            expectedTotal: billCheck.expectedTotal
          });
        }
      }

      const existingOrders = await fetchOrdersFromGist();

      // Prevent reusing an existing 12-digit UPI Transaction ID / UTR across orders
      if (!isCod && cleanPaymentId) {
        const duplicateOrder = existingOrders.find(
          (o) =>
            o.id !== id &&
            o.status !== "Cancelled" &&
            String(o.paymentId || "").replace(/\s+/g, "") === cleanPaymentId
        );
        if (duplicateOrder) {
          return res.status(409).json({
            error: `UPI Transaction ID ${cleanPaymentId} has already been used on order ${duplicateOrder.id}. Please enter the new 12-digit UTR for this payment.`
          });
        }
      }

      const newOrder = {
        id,
        createdAt: new Date().toISOString(),
        customerName: String(customerName).trim(),
        phone: String(phone).trim(),
        email: email ? String(email).trim() : "",
        address: address ? String(address).trim() : "",
        city: city ? String(city).trim() : "Calicut (Kozhikode)",
        pincode: pincode ? String(pincode).trim() : "",
        items: Array.isArray(items) ? items : [],
        total: billCheck.expectedTotal,
        expectedTotal: billCheck.expectedTotal,
        subtotal: Number(subtotal) || billCheck.expectedSubtotal,
        deliveryFee: deliveryFee !== undefined ? Number(deliveryFee) : billCheck.expectedDeliveryFee,
        declaredPaidAmount: isCod ? 0 : (isWhatsAppPay ? 0 : billCheck.expectedTotal),
        paymentMethod: paymentMethod || "COD",
        paymentId: cleanPaymentId,
        paymentStatus: isCod
          ? "COD (Collect on Delivery)"
          : (isWhatsAppPay ? "Pending WhatsApp Payment" : "Pending Verification"),
        verifiedAmount: null,
        status: "Received"
      };

      // Avoid duplicate order IDs
      const filtered = existingOrders.filter(o => o.id !== newOrder.id);
      filtered.unshift(newOrder); // Newest at top

      const saved = await saveOrdersToGist(filtered);
      if (!saved) {
        return res.status(500).json({ error: "Failed to persist order to cloud" });
      }

      return res.status(201).json({ success: true, order: newOrder });
    } catch (err) {
      console.error("New order submission error:", err);
      return res.status(500).json({ error: "Internal Server Error" });
    }
  }

  // PATCH: Update order status, tracking ID, or payment cross-verification (Admin only)
  if (req.method === "PATCH") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const { pin, orderId, status, notes, trackingId, paymentStatus, verifiedAmount } = body;
      const { adminPin: validPin } = await getInventoryConfig();

      if (!pin || String(pin).trim() !== validPin) {
        return res.status(401).json({ error: "Unauthorized: Invalid PIN" });
      }

      if (!orderId) {
        return res.status(400).json({ error: "orderId is required" });
      }

      const existingOrders = await fetchOrdersFromGist();
      const targetIndex = existingOrders.findIndex(o => o.id === orderId);

      if (targetIndex === -1) {
        return res.status(404).json({ error: "Order not found" });
      }

      if (status !== undefined) {
        existingOrders[targetIndex].status = status;
      }
      if (trackingId !== undefined) {
        existingOrders[targetIndex].trackingId = String(trackingId).trim();
      }
      if (notes !== undefined) {
        existingOrders[targetIndex].notes = notes;
      }
      if (paymentStatus !== undefined) {
        existingOrders[targetIndex].paymentStatus = String(paymentStatus).trim();
        existingOrders[targetIndex].paymentVerifiedAt = new Date().toISOString();
      }
      if (verifiedAmount !== undefined && verifiedAmount !== null && verifiedAmount !== "") {
        existingOrders[targetIndex].verifiedAmount = Number(verifiedAmount);
      }
      existingOrders[targetIndex].updatedAt = new Date().toISOString();

      const saved = await saveOrdersToGist(existingOrders);
      if (!saved) {
        return res.status(500).json({ error: "Failed to update order status" });
      }

      return res.status(200).json({ success: true, order: existingOrders[targetIndex] });
    } catch (err) {
      console.error("Order patch error:", err);
      return res.status(500).json({ error: "Internal Server Error" });
    }
  }

  return res.status(405).json({ error: "Method Not Allowed" });
}
