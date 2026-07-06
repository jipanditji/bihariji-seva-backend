const bookingService = require('../services/booking.service');
const paymentService = require('../services/payment.service');
const env = require('../config/env');
const logger = require('../utils/logger');

/**
 * Create (or retry) a Razorpay order for a booking that is still pending payment.
 */
async function createOrder(req, res, next) {
  try {
    const { bookingId } = req.body;
    const booking = await bookingService.getBookingFull(bookingId);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    if (booking.status === 'confirmed') {
      return res.status(409).json({ error: 'Booking already paid' });
    }

    const order = await paymentService.createPaymentOrderForBooking(booking);
    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: env.razorpay.keyId, // public key, safe to expose to the browser
      bookingRef: booking.booking_ref,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Called by the frontend right after Razorpay Checkout succeeds. Fast-tracks
 * the UI to "verifying" state — final confirmation still comes from the webhook.
 */
async function clientCallback(req, res, next) {
  try {
    const { orderId, paymentId, signature } = req.body;
    const valid = await paymentService.recordClientSideCallback({ orderId, paymentId, signature });
    if (!valid) {
      return res.status(400).json({ error: 'Signature mismatch — payment not trusted yet', status: 'pending_verification' });
    }
    res.json({ status: 'pending_verification' });
  } catch (err) {
    next(err);
  }
}

/**
 * Razorpay server-to-server webhook. Must receive the raw request body
 * (see server.js — this route is mounted BEFORE the JSON body parser).
 */
async function razorpayWebhook(req, res, next) {
  try {
    const signatureHeader = req.headers['x-razorpay-signature'];
    const result = await paymentService.processRazorpayWebhook({
      rawBody: req.body, // raw Buffer, see express.raw() in routes
      signatureHeader,
    });

    if (result.processed && result.status === 'captured') {
      await paymentService.ensureReceiptForBooking(result.bookingId).catch((e) =>
        logger.error('Receipt generation failed', e),
      );
    }

    res.json({ received: true });
  } catch (err) {
    next(err);
  }
}

module.exports = { createOrder, clientCallback, razorpayWebhook };
