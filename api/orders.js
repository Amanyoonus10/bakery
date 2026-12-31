import { metric } from "@vercel/functions";
import {
  computeServerBill,
  fetchOrdersFromGist,
  getInventoryConfig,
  getPaymentRuntimeConfig,
  saveOrdersToGist,
  validateCustomerFields
} from "../src/server/orders-store.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-pin");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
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

  // POST: Record Cash on Delivery (COD) customer order from storefront
  // (Online Razorpay orders must go through /api/razorpay-order and /api/razorpay-verify)
  if (req.method === "POST") {
    const runtime = getPaymentRuntimeConfig();
    if (!runtime.paymentsEnabled) {
      metric("orders.created", 1, { method: "cod", outcome: "blocked" });
      return res.status(503).json({
        error: "Online payments and checkout are temporarily paused. Contact +91 94471 23450 on WhatsApp.",
        paymentsBlocked: true
      });
    }

    const startedAt = performance.now();

    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const {
        id,
        items,
        total,
        subtotal,
        deliveryFee,
        couponCode,
        paymentMethod
      } = body;

      const isCod = String(paymentMethod || "").toUpperCase().includes("COD");
      if (!isCod) {
        metric("orders.created", 1, { method: "online", outcome: "rejected_direct_post" });
        return res.status(400).json({
          error: "Online payments must be verified through /api/razorpay-verify."
        });
      }

      const customerCheck = validateCustomerFields(body);
      if (!customerCheck.valid) {
        metric("orders.created", 1, { method: "cod", outcome: "invalid_customer" });
        return res.status(400).json({ error: customerCheck.error });
      }

      const { priceOverrides } = await getInventoryConfig();
      const billCheck = computeServerBill(items, couponCode, priceOverrides);
      if (!billCheck.valid) {
        metric("orders.created", 1, { method: "cod", outcome: "invalid_bill" });
        return res.status(400).json({ error: billCheck.error });
      }

      const submittedTotal = Number(total) || 0;
      if (submittedTotal > 0 && submittedTotal < billCheck.expectedTotal) {
        metric("orders.created", 1, { method: "cod", outcome: "total_mismatch" });
        return res.status(400).json({
          error: `Order total mismatch: expected ₹${billCheck.expectedTotal}, received ₹${submittedTotal}.`,
          expectedTotal: billCheck.expectedTotal
        });
      }

      const c = customerCheck.customer;
      const existingOrders = await fetchOrdersFromGist();
      const cleanOrderId = String(id || `KB-COD-${Math.floor(100000 + Math.random() * 900000)}`).trim();

      const newOrder = {
        id: cleanOrderId,
        createdAt: new Date().toISOString(),
        customerName: c.customerName,
        phone: c.phone,
        email: c.email,
        address: c.address,
        city: c.city,
        pincode: c.pincode,
        items: billCheck.items,
        total: billCheck.expectedTotal,
        expectedTotal: billCheck.expectedTotal,
        subtotal: Number(subtotal) || billCheck.expectedSubtotal,
        discount: billCheck.expectedDiscount,
        couponCode: billCheck.couponCode,
        deliveryFee: deliveryFee !== undefined ? Number(deliveryFee) : billCheck.expectedDeliveryFee,
        declaredPaidAmount: 0,
        paymentMethod: "Cash on Delivery (COD)",
        paymentId: null,
        paymentStatus: "COD (Collect on Delivery)",
        verifiedAmount: null,
        status: "Received"
      };

      const filtered = existingOrders.filter((o) => o.id !== newOrder.id);
      filtered.unshift(newOrder);

      const saved = await saveOrdersToGist(filtered);
      if (!saved) {
        metric("orders.created", 1, { method: "cod", outcome: "persist_failed" });
        return res.status(500).json({ error: "Failed to persist order to cloud" });
      }

      metric("orders.created", 1, { method: "cod", outcome: "success" });
      return res.status(201).json({ success: true, order: newOrder });
    } catch (err) {
      console.error("New order submission error:", err);
      metric("orders.created", 1, { method: "cod", outcome: "error" });
      return res.status(500).json({ error: "Internal Server Error" });
    } finally {
      metric("orders.duration_ms", performance.now() - startedAt);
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
      const targetIndex = existingOrders.findIndex((o) => o.id === orderId);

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

      metric("orders.updated", 1, { outcome: "success" });
      return res.status(200).json({ success: true, order: existingOrders[targetIndex] });
    } catch (err) {
      console.error("Order update error:", err);
      metric("orders.updated", 1, { outcome: "error" });
      return res.status(500).json({ error: "Internal Server Error" });
    }
  }

  return res.status(405).json({ error: "Method Not Allowed" });
}
