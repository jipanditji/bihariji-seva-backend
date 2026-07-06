const express = require('express');
const { body } = require('express-validator');
const { validate } = require('../middleware/validate');
const controller = require('../controllers/payment.controller');

const router = express.Router();

router.post(
  '/create-order',
  [body('bookingId').isUUID().withMessage('Valid bookingId is required')],
  validate,
  controller.createOrder,
);

router.post(
  '/client-callback',
  [
    body('orderId').isString().notEmpty(),
    body('paymentId').isString().notEmpty(),
    body('signature').isString().notEmpty(),
  ],
  validate,
  controller.clientCallback,
);

// NOTE: the actual /api/payments/webhook/razorpay route is registered directly
// on the app in server.js, BEFORE express.json(), so the raw byte body is
// available for signature verification. It intentionally does not live here.

module.exports = router;
