import crypto from "node:crypto";

const RAZORPAY_API_BASE = "https://api.razorpay.com/v1";

/**
 * Call Razorpay REST API with Basic Auth using Key ID & Key Secret.
 */
export async function razorpayRequest(path, { method = "GET", body, keyId, keySecret }) {
  if (!keyId || !keySecret) {
    throw new Error("Razorpay API credentials are not configured.");
  }

  const credentials = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const headers = {
    Authorization: `Basic ${credentials}`,
    Accept: "application/json"
  };

  const options = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`${RAZORPAY_API_BASE}${path}`, options);
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errMsg = data?.error?.description || data?.error?.reason || `Razorpay API error (${res.status})`;
    const error = new Error(errMsg);
    error.statusCode = res.status;
    error.razorpayError = data?.error || null;
    throw error;
  }

  return data;
}

function timingSafeHexEqual(a, b) {
  const cleanA = String(a || "").trim();
  const cleanB = String(b || "").trim();
  if (!cleanA || !cleanB || cleanA.length !== cleanB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(cleanA, "utf8"), Buffer.from(cleanB, "utf8"));
}

/**
 * Verify Razorpay Checkout signature: HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id).
 */
export function verifyCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  return timingSafeHexEqual(expected, signature);
}

/**
 * Verify Razorpay webhook X-Razorpay-Signature against raw request body.
 */
export function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");
  return timingSafeHexEqual(expected, signature);
}

/**
 * Create a tamper-proof HMAC token binding server-computed order details to a Razorpay Order.
 */
export function signOrderToken(payload, secret) {
  if (!secret) return "";
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOrderToken(token, secret) {
  if (!token || !secret || !String(token).includes(".")) return null;
  const [encoded, sig] = String(token).split(".", 2);
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
  if (!timingSafeHexEqual(expectedSig, sig)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export async function readRawBody(req) {
  if (typeof req.rawBody === "string") return req.rawBody;
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString("utf8");

  if (typeof req.on === "function" && !req.readableEnded) {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
    }
    if (chunks.length > 0) {
      return Buffer.concat(chunks).toString("utf8");
    }
  }

  if (typeof req.body === "string") return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
  return JSON.stringify(req.body || {});
}
