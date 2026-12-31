import { metric } from "@vercel/functions";
import {
  computeServerBill,
  getInventoryConfig,
  getPaymentRuntimeConfig,
  upsertVerifiedRazorpayOrder,
  validateCustomerFields
} from "../src/server/orders-store.js";
import {
  razorpayRequest,
  verifyCheckoutSignature,
  verifyOrderToken
} from "../src/server/razorpay-client.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const runtime = getPaymentRuntimeConfig();
  if (!runtime.paymentsEnabled) {
    metric("razorpay_payment.verified", 1, { outcome: "blocked" });
    return res.status(503).json({
      error: "Online payments and checkout are temporarily paused. Contact +91 94471 23450 on WhatsApp.",
      paymentsBlocked: true
    });
  }

  const startedAt = performance.now();

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const razorpayOrderId = String(body.razorpay_order_id || "").trim();
    const razorpayPaymentId = String(body.razorpay_payment_id || "").trim();
    const razorpaySignature = String(body.razorpay_signature || "").trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      metric("razorpay_payment.verified", 1, { outcome: "missing_fields" });
      return res.status(400).json({ error: "Missing Razorpay payment confirmation fields." });
    }

    // 1. Cryptographic signature check using Razorpay Key Secret
    const signatureValid = verifyCheckoutSignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
      keySecret: runtime.keySecret
    });

    if (!signatureValid) {
      metric("razorpay_payment.verified", 1, { outcome: "invalid_signature" });
      return res.status(400).json({ error: "Invalid Razorpay payment signature." });
    }

    // 2. Verify signed server token (preferred) or recompute server bill
    const tokenData = verifyOrderToken(body.orderToken, runtime.keySecret);
    let expectedAmountPaise;
    let orderMeta;

    if (tokenData && tokenData.razorpayOrderId === razorpayOrderId) {
      expectedAmountPaise = Number(tokenData.amountPaise);
      orderMeta = {
        receiptId: tokenData.receiptId,
        customer: tokenData.customer,
        items: tokenData.items,
        subtotal: tokenData.subtotal,
        discount: tokenData.discount,
        deliveryFee: tokenData.deliveryFee,
        couponCode: tokenData.couponCode,
        expectedTotal: tokenData.expectedTotal
      };
    } else {
      const customerCheck = validateCustomerFields(body);
      if (!customerCheck.valid) {
        metric("razorpay_payment.verified", 1, { outcome: "invalid_customer" });
        return res.status(400).json({ error: customerCheck.error });
      }
      const { priceOverrides } = await getInventoryConfig();
      const bill = computeServerBill(body.items, body.couponCode, priceOverrides);
      if (!bill.valid) {
        metric("razorpay_payment.verified", 1, { outcome: "invalid_bill" });
        return res.status(400).json({ error: bill.error });
      }
      expectedAmountPaise = bill.amountPaise;
      orderMeta = {
        receiptId: `KB-${Math.floor(100000 + Math.random() * 900000)}`,
        customer: customerCheck.customer,
        items: bill.items,
        subtotal: bill.expectedSubtotal,
        discount: bill.expectedDiscount,
        deliveryFee: bill.expectedDeliveryFee,
        couponCode: bill.couponCode,
        expectedTotal: bill.expectedTotal
      };
    }

    // 3. Cross-verify directly with Razorpay REST API (order match, currency, exact amount, capture status)
    const [rzpOrder, rzpPaymentRaw] = await Promise.all([
      razorpayRequest(`/orders/${encodeURIComponent(razorpayOrderId)}`, {
        keyId: runtime.keyId,
        keySecret: runtime.keySecret
      }),
      razorpayRequest(`/payments/${encodeURIComponent(razorpayPaymentId)}`, {
        keyId: runtime.keyId,
        keySecret: runtime.keySecret
      })
    ]);

    let rzpPayment = rzpPaymentRaw;

    if (rzpPayment.order_id !== razorpayOrderId || rzpOrder.id !== razorpayOrderId) {
      metric("razorpay_payment.verified", 1, { outcome: "order_mismatch" });
      return res.status(400).json({ error: "Razorpay payment does not belong to this order." });
    }

    if (String(rzpPayment.currency || "").toUpperCase() !== "INR") {
      metric("razorpay_payment.verified", 1, { outcome: "currency_mismatch" });
      return res.status(400).json({ error: "Unexpected payment currency." });
    }

    if (Number(rzpPayment.amount) !== expectedAmountPaise || Number(rzpOrder.amount) !== expectedAmountPaise) {
      metric("razorpay_payment.verified", 1, { outcome: "amount_mismatch" });
      return res.status(400).json({
        error: `Paid amount mismatch. Expected ₹${Math.round(expectedAmountPaise / 100)}.`
      });
    }

    // Auto-capture if Razorpay account is configured for manual capture
    if (rzpPayment.status === "authorized") {
      rzpPayment = await razorpayRequest(`/payments/${encodeURIComponent(razorpayPaymentId)}/capture`, {
        method: "POST",
        keyId: runtime.keyId,
        keySecret: runtime.keySecret,
        body: { amount: expectedAmountPaise, currency: "INR" }
      });
    }

    if (rzpPayment.status !== "captured") {
      metric("razorpay_payment.verified", 1, { outcome: "not_captured" });
      return res.status(400).json({
        error: `Payment is not captured yet (status: ${rzpPayment.status}).`
      });
    }

    const channel = String(rzpPayment.method || "online").toLowerCase();
    const channelLabel = channel === "upi" ? "Razorpay UPI" : channel === "card" ? "Razorpay Card" : channel === "netbanking" ? "Razorpay Netbanking" : "Razorpay Online";
    const c = orderMeta.customer;

    const persistResult = await upsertVerifiedRazorpayOrder({
      id: orderMeta.receiptId || rzpOrder.receipt || `KB-${Math.floor(100000 + Math.random() * 900000)}`,
      customerName: c.customerName,
      phone: c.phone,
      email: c.email,
      address: c.address,
      city: c.city,
      pincode: c.pincode,
      items: orderMeta.items,
      subtotal: orderMeta.subtotal,
      discount: orderMeta.discount,
      couponCode: orderMeta.couponCode,
      deliveryFee: orderMeta.deliveryFee,
      total: orderMeta.expectedTotal,
      verifiedAmount: Math.round(Number(rzpPayment.amount) / 100),
      paymentMethod: channelLabel,
      paymentChannel: channel,
      paymentId: rzpPayment.id,
      razorpayOrderId: rzpOrder.id
    });

    if (!persistResult.saved) {
      metric("razorpay_payment.verified", 1, { outcome: "persist_failed", method: channel });
      return res.status(500).json({ error: "Payment captured, but failed to save order record." });
    }

    metric("razorpay_payment.verified", 1, { outcome: "success", method: channel });
    return res.status(200).json({
      success: true,
      order: persistResult.order
    });
  } catch (err) {
    console.error("Razorpay verify error:", err);
    metric("razorpay_payment.verified", 1, { outcome: "error" });
    return res.status(err.statusCode && err.statusCode >= 400 ? err.statusCode : 500).json({
      error: err.message || "Payment verification failed."
    });
  } finally {
    metric("razorpay_verify.duration_ms", performance.now() - startedAt);
  }
}
