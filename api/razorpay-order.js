import { metric } from "@vercel/functions";
import {
  computeServerBill,
  getInventoryConfig,
  getPaymentRuntimeConfig,
  validateCustomerFields
} from "../src/server/orders-store.js";
import { razorpayRequest, signOrderToken } from "../src/server/razorpay-client.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const runtime = getPaymentRuntimeConfig();

  // GET: Expose non-secret payment readiness state and public Key ID
  if (req.method === "GET") {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    metric("payment_config.checked", 1, {
      enabled: String(runtime.paymentsEnabled),
      mode: runtime.mode
    });
    return res.status(200).json({
      paymentsEnabled: runtime.paymentsEnabled,
      paymentsBlocked: runtime.paymentsBlocked,
      keyId: runtime.paymentsEnabled ? runtime.keyId : null,
      mode: runtime.mode,
      reason: runtime.reason
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  if (!runtime.paymentsEnabled) {
    metric("razorpay_order.created", 1, { outcome: "blocked" });
    return res.status(503).json({
      error: "Online payments and checkout are temporarily paused. Contact +91 94471 23450 on WhatsApp.",
      paymentsBlocked: true
    });
  }

  const startedAt = performance.now();

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const customerCheck = validateCustomerFields(body);
    if (!customerCheck.valid) {
      metric("razorpay_order.created", 1, { outcome: "invalid_customer" });
      return res.status(400).json({ error: customerCheck.error });
    }

    const { priceOverrides } = await getInventoryConfig();
    const bill = computeServerBill(body.items, body.couponCode, priceOverrides);
    if (!bill.valid) {
      metric("razorpay_order.created", 1, { outcome: "invalid_bill" });
      return res.status(400).json({ error: bill.error });
    }

    const receiptId = `KB-${Math.floor(100000 + Math.random() * 900000)}`;
    const c = customerCheck.customer;
    const itemSummary = bill.items
      .map((i) => `${i.name} (${i.weight}) x${i.quantity}`)
      .join(", ")
      .slice(0, 240);

    // Create amount-locked Razorpay Order on server
    const rzpOrder = await razorpayRequest("/orders", {
      method: "POST",
      keyId: runtime.keyId,
      keySecret: runtime.keySecret,
      body: {
        amount: bill.amountPaise,
        currency: "INR",
        receipt: receiptId,
        notes: {
          receipt_id: receiptId,
          customer_name: c.customerName.slice(0, 120),
          phone: c.phone.slice(0, 32),
          email: c.email.slice(0, 120),
          address: c.address.slice(0, 240),
          city: c.city.slice(0, 80),
          pincode: c.pincode,
          coupon: bill.couponCode || "",
          items_summary: itemSummary
        }
      }
    });

    const orderToken = signOrderToken(
      {
        razorpayOrderId: rzpOrder.id,
        receiptId,
        amountPaise: bill.amountPaise,
        expectedTotal: bill.expectedTotal,
        subtotal: bill.expectedSubtotal,
        discount: bill.expectedDiscount,
        deliveryFee: bill.expectedDeliveryFee,
        couponCode: bill.couponCode,
        customer: c,
        items: bill.items,
        createdAt: Date.now()
      },
      runtime.keySecret
    );

    metric("razorpay_order.created", 1, { outcome: "success", mode: runtime.mode });
    return res.status(201).json({
      success: true,
      keyId: runtime.keyId,
      orderId: rzpOrder.id,
      receiptId,
      amount: bill.expectedTotal,
      amountPaise: rzpOrder.amount,
      currency: rzpOrder.currency || "INR",
      subtotal: bill.expectedSubtotal,
      discount: bill.expectedDiscount,
      deliveryFee: bill.expectedDeliveryFee,
      couponCode: bill.couponCode,
      orderToken
    });
  } catch (err) {
    console.error("Razorpay order creation error:", err);
    metric("razorpay_order.created", 1, { outcome: "error" });
    return res.status(err.statusCode && err.statusCode >= 400 ? err.statusCode : 500).json({
      error: err.message || "Unable to initiate Razorpay payment right now."
    });
  } finally {
    metric("razorpay_order.duration_ms", performance.now() - startedAt);
  }
}
