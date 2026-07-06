const bookingService = require('../services/booking.service');

async function createBooking(req, res, next) {
  try {
    const { customer, sevaPackageCode, sankalp, delivery, notes } = req.body;
    const result = await bookingService.createBooking({ customer, sevaPackageCode, sankalp, delivery, notes });
    res.status(201).json({
      bookingId: result.booking.id,
      bookingRef: result.booking.booking_ref,
      amountPaise: result.booking.amount_paise,
      sevaPackage: { name: result.sevaPackage.name, code: result.sevaPackage.code },
    });
  } catch (err) {
    next(err);
  }
}

async function getBookingByRef(req, res, next) {
  try {
    const booking = await bookingService.getBookingByRef(req.params.bookingRef);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    const full = await bookingService.getBookingFull(booking.id);
    res.json(full);
  } catch (err) {
    next(err);
  }
}

module.exports = { createBooking, getBookingByRef };
