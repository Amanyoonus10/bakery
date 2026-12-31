import { metric } from "@vercel/functions";
import {
  getPaymentRuntimeConfig,
  upsertVerifiedRazorpayOrder
} from "../src/server/orders-store.js";
import {
  razorpayRequest,
  readRawBody,
  verifyWebhookSignature
} from "../src/server/razorpay-client.js";

export const config = {
  api: {
    bodyParser: false
  }
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const runtime = getPaymentRuntimeConfig();
  if (!runtime.webhookSecret) {
    metric("razorpay_webhook.processed", 1, { outcome: "unconfigured" });
    return res.status(503).json({ error: "Webhook secret is not configured." });
  }

  const startedAt = performance.now();

  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers["x-razorpay-signature"];

    if (!verifyWebhookSignature({ rawBody, signature, webhookSecret: runtime.webhookSecret })) {
      metric("razorpay_webhook.processed", 1, { outcome: "invalid_signature" });
      return res.status(401).json({ error: "Invalid webhook signature" });
    }

    const eventPayload = JSON.parse(rawBody || "{}");
    const event = String(eventPayload.event || "unknown");

    if (event === "payment.captured" || event === "order.paid") {
      const paymentEntity = eventPayload.payload?.payment?.entity || {};
      const orderEntity = eventPayload.payload?.order?.entity || {};
      const paymentId = paymentEntity.id;
      const orderId = paymentEntity.order_id || orderEntity.id;

      if (!paymentId || !orderId) {
        metric("razorpay_webhook.processed", 1, { event, outcome: "missing_ids" });
        return res.status(200).json({ received: true });
      }

      // Cross-check payment directly with Razorpay REST API when credentials are present
      let livePayment = paymentEntity;
      if (runtime.keysConfigured) {
        livePayment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, {
          keyId: runtime.keyId,
          keySecret: runtime.keySecret
        });
      }

      if (livePayment.status === "captured" && String(livePayment.currency || "").toUpperCase() === "INR") {
        const notes = { ...(orderEntity.notes || {}), ...(livePayment.notes || {}) };
        const amountRupees = Math.round(Number(livePayment.amount) / 100);
        const channel = String(livePayment.method || "online").toLowerCase();
        const channelLabel = channel === "upi" ? "Razorpay UPI" : channel === "card" ? "Razorpay Card" : channel === "netbanking" ? "Razorpay Netbanking" : "Razorpay Online";

        await upsertVerifiedRazorpayOrder({
          id: notes.receipt_id || orderEntity.receipt || `KB-${Math.floor(100000 + Math.random() * 900000)}`,
          customerName: notes.customer_name || "Razorpay Customer",
          phone: notes.phone || livePayment.contact || "",
          email: notes.email || livePayment.email || "",
          address: notes.address || "",
          city: notes.city || "Calicut (Kozhikode)",
          pincode: notes.pincode || "",
          items: notes.items_summary ? [{ name: notes.items_summary, weight: "Order", quantity: 1, unitPrice: amountRupees }] : [],
          subtotal: amountRupees,
          deliveryFee: 0,
          total: amountRupees,
          verifiedAmount: amountRupees,
          paymentMethod: channelLabel,
          paymentChannel: channel,
          paymentId: livePayment.id,
          razorpayOrderId: orderId
        });
      }

      metric("razorpay_webhook.processed", 1, { event, outcome: "success" });
      return res.status(200).json({ received: true });
    }

    metric("razorpay_webhook.processed", 1, { event, outcome: "ignored" });
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error("Razorpay webhook error:", err);
    metric("razorpay_webhook.processed", 1, { outcome: "error" });
    return res.status(500).json({ error: "Internal Server Error" });
  } finally {
    metric("razorpay_webhook.duration_ms", performance.now() - startedAt);
  }
}
