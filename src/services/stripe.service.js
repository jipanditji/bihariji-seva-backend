const Stripe = require('stripe');
const env = require('../config/env');

const stripe = new Stripe(env.stripe.secretKey);

/**
 * Create a PaymentIntent for a booking. Amount must be in the smallest currency unit (paise).
 */
async function createPaymentIntent({ amountPaise, bookingRef, metadata = {} }) {
  return stripe.paymentIntents.create({
    amount: amountPaise,
    currency: 'inr',
    metadata: { bookingRef, ...metadata },
  });
}

/**
 * Verify and construct a webhook event from the raw request body.
 * Throws if the signature is invalid — callers must catch and respond 400.
 */
function constructWebhookEvent({ rawBody, signatureHeader }) {
  return stripe.webhooks.constructEvent(rawBody, signatureHeader, env.stripe.webhookSecret);
}

module.exports = { stripe, createPaymentIntent, constructWebhookEvent };
