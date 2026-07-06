const { query, withTransaction } = require('../config/db');
const razorpayService = require('./razorpay.service');
const bookingService = require('./booking.service');
const receiptService = require('./receipt.service');
const logger = require('../utils/logger');

/**
 * Creates a Razorpay order for an existing pending_payment booking and
 * records it in the payments ledger as 'created'. Safe to call again for
 * a retry — each attempt gets its own payments row.
 */
async function createPaymentOrderForBooking(booking) {
  const order = await razorpayService.createOrder({
    amountPaise: booking.amount_paise,
    bookingRef: booking.booking_ref,
    notes: { bookingId: booking.id },
  });

  await query(
    `INSERT INTO payments (booking_id, gateway, gateway_order_id, amount_paise, status)
     VALUES ($1, 'razorpay', $2, $3, 'created')`,
    [booking.id, order.id, booking.amount_paise],
  );

  return order;
}

/**
 * Called from the client-side checkout success callback. This is NOT
 * sufficient on its own to mark a booking paid — it only fast-tracks the UI.
 * The webhook is what actually confirms payment server-to-server.
 */
async function recordClientSideCallback({ orderId, paymentId, signature }) {
  const isValid = razorpayService.verifyPaymentSignature({ orderId, paymentId, signature });
  await query(
    `UPDATE payments
     SET gateway_payment_id = $1, gateway_signature = $2
     WHERE gateway_order_id = $3`,
    [paymentId, signature, orderId],
  );
  return isValid;
}

/**
 * Source of truth for payment confirmation. Verifies the webhook signature
 * against the RAW request body, then updates payment + booking status
 * idempotently (safe to receive the same webhook more than once).
 */
async function processRazorpayWebhook({ rawBody, signatureHeader }) {
  const verified = razorpayService.verifyWebhookSignature({ rawBody, signatureHeader });
  if (!verified) {
    logger.warn('Rejected Razorpay webhook: invalid signature');
    const err = new Error('Invalid webhook signature');
    err.status = 400;
    throw err;
  }

  const payload = JSON.parse(rawBody.toString('utf8'));
  const event = payload.event;
  const paymentEntity = payload.payload?.payment?.entity;
  if (!paymentEntity) {
    logger.info(`Webhook event ${event} had no payment entity — ignoring`);
    return { ignored: true };
  }

  const orderId = paymentEntity.order_id;
  const paymentId = paymentEntity.id;

  return withTransaction(async (client) => {
    const paymentRes = await client.query(
      'SELECT * FROM payments WHERE gateway_order_id = $1 FOR UPDATE',
      [orderId],
    );
    const paymentRow = paymentRes.rows[0];
    if (!paymentRow) {
      logger.warn(`Webhook for unknown order_id ${orderId} — no matching payment row`);
      return { ignored: true };
    }

    // Idempotency: if we've already recorded this exact payment as captured, do nothing.
    if (paymentRow.status === 'captured' && paymentRow.gateway_payment_id === paymentId) {
      return { alreadyProcessed: true };
    }

    let newStatus = paymentRow.status;
    if (event === 'payment.captured') newStatus = 'captured';
    else if (event === 'payment.authorized') newStatus = 'authorized';
    else if (event === 'payment.failed') newStatus = 'failed';

    await client.query(
      `UPDATE payments
       SET gateway_payment_id = $1, status = $2, webhook_verified = true, raw_webhook_payload = $3
       WHERE id = $4`,
      [paymentId, newStatus, payload, paymentRow.id],
    );

    if (newStatus === 'captured') {
      await client.query(`UPDATE bookings SET status = 'confirmed' WHERE id = $1`, [paymentRow.booking_id]);
    } else if (newStatus === 'failed') {
      await client.query(`UPDATE bookings SET status = 'failed' WHERE id = $1`, [paymentRow.booking_id]);
    }

    return { processed: true, status: newStatus, bookingId: paymentRow.booking_id };
  });
}

/**
 * After a booking is confirmed, generate (or re-fetch) its PDF receipt.
 */
async function ensureReceiptForBooking(bookingId) {
  const existing = await query('SELECT * FROM receipts WHERE booking_id = $1', [bookingId]);
  if (existing.rows.length) return existing.rows[0];

  const full = await bookingService.getBookingFull(bookingId);
  const paymentRes = await query(
    `SELECT * FROM payments WHERE booking_id = $1 AND status = 'captured' ORDER BY updated_at DESC LIMIT 1`,
    [bookingId],
  );
  const payment = paymentRes.rows[0];
  if (!full || !payment) return null;

  const filePath = await receiptService.generateReceipt({
    booking: full,
    sankalp: full.sankalp,
    payment,
    sevaPackage: full.seva_package,
  });

  const inserted = await query(
    `INSERT INTO receipts (booking_id, file_path) VALUES ($1, $2) RETURNING *`,
    [bookingId, filePath],
  );
  return inserted.rows[0];
}

module.exports = {
  createPaymentOrderForBooking,
  recordClientSideCallback,
  processRazorpayWebhook,
  ensureReceiptForBooking,
};
