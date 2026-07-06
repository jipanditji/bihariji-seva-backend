const express = require('express');
const { body, param } = require('express-validator');
const { validate } = require('../middleware/validate');
const controller = require('../controllers/booking.controller');

const router = express.Router();

router.post(
  '/',
  [
    body('customer.name').isString().trim().notEmpty().withMessage('Name is required'),
    body('customer.phone')
      .matches(/^[6-9]\d{9}$/)
      .withMessage('Enter a valid 10-digit Indian mobile number'),
    body('customer.email').optional().isEmail(),
    body('sevaPackageCode').isString().notEmpty(),
    body('sankalp.devoteeName').isString().trim().notEmpty().withMessage('Devotee name is required for sankalp'),
    body('sankalp.gotra').optional().isString(),
    body('sankalp.wish').optional().isString().isLength({ max: 1000 }),
    body('delivery.address').optional().isString(),
    body('delivery.pincode').optional().matches(/^\d{6}$/).withMessage('Enter a valid 6-digit PIN code'),
  ],
  validate,
  controller.createBooking,
);

router.get('/:bookingRef', [param('bookingRef').isString().notEmpty()], validate, controller.getBookingByRef);

module.exports = router;
