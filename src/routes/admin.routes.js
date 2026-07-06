const express = require('express');
const { body } = require('express-validator');
const { validate } = require('../middleware/validate');
const { requireAdmin } = require('../middleware/auth');
const controller = require('../controllers/admin.controller');

const router = express.Router();

router.post(
  '/login',
  [body('email').isEmail(), body('password').isString().notEmpty()],
  validate,
  controller.login,
);

// Everything below requires a valid admin JWT.
router.use(requireAdmin);

router.get('/bookings', controller.listBookings);
router.get('/bookings/export.csv', controller.exportBookingsCsv);
router.get('/bookings/:id', controller.getBookingDetail);

module.exports = router;
