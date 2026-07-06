const Razorpay = require('razorpay');
const crypto = require('crypto');
const env = require('../config/env');

const razorpay = new Razorpay({
  key_id: env.razorpay.keyId,
  key_secret: env.razorpay.keySecret,
});

/**
 * Create a Razorpay order for a booking. Amount must already be in paise.
 */
async function createOrder({ amountPaise, bookingRef, notes = {} }) {
  return razorpay.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: bookingRef,
    notes,
  });
}

/**
 * Verify the signature returned to the browser after checkout (client-side callback).
 * This is a first line of defence only — the webhook (verifyWebhookSignature) is the
 * source of truth and is what actually marks a booking as paid.
 */
function verifyPaymentSignature({ orderId, paymentId, signature }) {
  const expected = crypto
    .createHmac('sha256', env.razorpay.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeEqual(expected, signature);
}

/**
 * Verify a Razorpay webhook payload using the raw request body (must be the exact
 * bytes received — do NOT verify against a re-serialized JSON object).
 */
function verifyWebhookSignature({ rawBody, signatureHeader }) {
  if (!signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', env.razorpay.webhookSecret)
    .update(rawBody)
    .digest('hex');
  return timingSafeEqual(expected, signatureHeader);
}

function timingSafeEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = {
  razorpay,
  createOrder,
  verifyPaymentSignature,
  verifyWebhookSignature,
};
